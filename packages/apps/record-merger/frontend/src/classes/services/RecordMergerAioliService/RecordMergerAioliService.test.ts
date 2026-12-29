import 'reflect-metadata';
import type { AioliInstance } from '@biowasm/aioli';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import type { RecordMergerConfig } from '../../../models/config.models';
import type {
  AlignmentResult,
  ConsensusParams,
} from '../../../models/pipeline.models';

import { RecordMergerAioliService } from './RecordMergerAioliService';

type MockAioliInstance = Pick<
  AioliInstance,
  'cat' | 'close' | 'downloadBlob' | 'exec' | 'ls' | 'mount' | 'write'
>;

let mockAioliInstances: MockAioliInstance[] = [];
let nextAioliFactory: () => MockAioliInstance;

vi.mock('@biowasm/aioli', () => {
  class AioliMock {
    public constructor() {
      const instance = nextAioliFactory();
      mockAioliInstances.push(instance);
      Object.assign(this, instance);
    }
  }
  return { default: AioliMock };
});

const SAMPLE_SAM = [
  '@HD\tVN:1.6\tSO:coordinate',
  '@SQ\tSN:ref1\tLN:4',
  'seq1\t0\tref1\t1\t60\t4M\t*\t0\t0\tACGT\tIIII',
].join('\n');

const createMockAioli = (overrides: Partial<MockAioliInstance> = {}): MockAioliInstance => {
  const files = new Map<string, Uint8Array>();
  return {
    cat: vi.fn().mockImplementation(async (path: string) => {
      if (path === 'aligned.sam' || path === 'consensus_aligned.sam') {
        return await Promise.resolve(SAMPLE_SAM);
      }
      const bytes = files.get(path);
      return await Promise.resolve(bytes ? new TextDecoder().decode(bytes) : false);
    }),
    close: vi.fn().mockResolvedValue(undefined),
    downloadBlob: vi.fn().mockImplementation(async (path: string) => (
      await Promise.resolve(new Blob([`mock-${path}`], { type: 'application/octet-stream' }))
    )),
    exec: vi.fn().mockResolvedValue({ stderr: '', stdout: '' }),
    ls: vi.fn().mockImplementation(async (path: string) => {
      if (files.has(path) || path.endsWith('.sam') || path.endsWith('.bam') || path.endsWith('.bai') || path.endsWith('.fai') || path === 'reference.fasta') {
        return await Promise.resolve({ size: 10 });
      }
      return await Promise.resolve(false);
    }),
    mount: vi.fn().mockImplementation(async (mounted: File[]) => {
      for (const file of mounted) {
        files.set(file.name, new Uint8Array(await file.arrayBuffer()));
      }
      return mounted.map((file) => file.name);
    }),
    write: vi.fn().mockImplementation(async ({ buffer, path }: { buffer: Uint8Array; path: string }) => {
      files.set(path, buffer);
      await Promise.resolve();
    }),
    ...overrides,
  };
};

const createAlignmentResult = (): AlignmentResult => ({
  baiBlobUrl: 'blob:bai',
  bamBlobUrl: 'blob:bam',
  executionTimeMs: 10,
  preset: 'map-ont',
  referenceFaiBlobUrl: 'blob:fai',
  referenceFastaBlobUrl: 'blob:ref',
  referenceId: 'ref1',
  referenceLength: 4,
  selectedIds: ['seq1'],
  selectedSubmissionIds: ['sub_1'],
});

const consensusParams: ConsensusParams = {
  callAmbiguous: true,
  callFract: 0.5,
  hetFract: 0.5,
  minDepth: 1,
  preset: 'map-ont',
  showDel: false,
  showIns: true,
};

const REF_SEQUENCE = { accessionVersion: 'ref1', header: 'ref1', id: 'ref1', length: 4, sequence: 'ACGT' };
const INPUT_SEQUENCE = { accessionVersion: 'seq1', header: 'seq1', id: 'seq1', length: 4, sequence: 'ACGT' };

describe('RecordMergerAioliService', () => {
  beforeEach(() => {
    mockAioliInstances = [];
    nextAioliFactory = () => createMockAioli();
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:mock-${Math.random()}`);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('mock-data', { status: 200 }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('overwrites fixed MEMFS paths via aioli.write across repeated consensus calls without mounting new files', async () => {
    const service = new RecordMergerAioliService({} as RecordMergerConfig);
    await service.runAlignment({
      preset: 'map-ont',
      referenceSequence: REF_SEQUENCE,
      selectedSequences: [INPUT_SEQUENCE],
      selectedSubmissionIds: ['sub_1'],
    });

    const aioli = mockAioliInstances[0];
    expect(aioli.mount).toHaveBeenCalledTimes(1);

    const alignmentResult = createAlignmentResult();
    await service.runConsensus({ alignmentResult, params: consensusParams });
    await service.runConsensus({ alignmentResult, params: { ...consensusParams, callFract: 0.7 } });

    expect(aioli.mount).toHaveBeenCalledTimes(1);
    expect(aioli.write).toHaveBeenCalledTimes(2);
    expect(aioli.write).toHaveBeenNthCalledWith(1, expect.objectContaining({
      flag: 'w',
      path: 'consensus_align.fasta',
    }));
    expect(aioli.write).toHaveBeenNthCalledWith(2, expect.objectContaining({
      flag: 'w',
      path: 'consensus_align.fasta',
    }));
    expect(aioli.exec).toHaveBeenCalledWith(
      'minimap2 -a -x map-ont --secondary=no reference.fasta consensus_align.fasta -o consensus_aligned.sam',
    );
  });

  it('rejects concurrent pipeline operations while another run is in progress', async () => {
    let releaseExec!: () => void;
    const blockingExec = new Promise<void>((resolve) => {
      releaseExec = resolve;
    });
    nextAioliFactory = () => createMockAioli({
      exec: vi.fn().mockImplementation(async () => {
        await blockingExec;
        return { stderr: '', stdout: '' };
      }),
    });

    const service = new RecordMergerAioliService({} as RecordMergerConfig);
    const firstRun = service.runAlignment({
      preset: 'map-ont',
      referenceSequence: REF_SEQUENCE,
      selectedSequences: [INPUT_SEQUENCE],
      selectedSubmissionIds: ['sub_1'],
    });

    await expect(service.runConsensus({
      alignmentResult: createAlignmentResult(),
      params: consensusParams,
    })).rejects.toThrow('Another Biowasm pipeline operation is already in progress.');

    releaseExec();
    await firstRun;
  });

  it('closes and clears the active worker on dispose()', async () => {
    const service = new RecordMergerAioliService({} as RecordMergerConfig);
    await service.runAlignment({
      preset: 'map-ont',
      referenceSequence: REF_SEQUENCE,
      selectedSequences: [INPUT_SEQUENCE],
      selectedSubmissionIds: ['sub_1'],
    });

    const firstWorker = mockAioliInstances[0];
    await service.dispose();
    expect(firstWorker.close).toHaveBeenCalledTimes(1);

    await service.runAlignment({
      preset: 'map-ont',
      referenceSequence: REF_SEQUENCE,
      selectedSequences: [INPUT_SEQUENCE],
      selectedSubmissionIds: ['sub_1'],
    });
    expect(mockAioliInstances).toHaveLength(2);
  });
});
