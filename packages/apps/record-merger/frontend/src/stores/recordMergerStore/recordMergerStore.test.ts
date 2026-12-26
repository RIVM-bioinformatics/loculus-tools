import 'reflect-metadata';
import { container } from 'tsyringe';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import type { RecordMergerAioliService } from '../../classes/services/RecordMergerAioliService';
import type { AlignmentResult } from '../../models/pipeline.models';
import { PIPELINE_STATUS } from '../../models/pipeline.models';

import { recordMergerStore } from './recordMergerStore';

const createAlignmentResult = (): AlignmentResult => ({
  baiBlobUrl: 'blob:bai-1',
  bamBlobUrl: 'blob:bam-1',
  executionTimeMs: 12,
  preset: 'map-ont',
  referenceFaiBlobUrl: 'blob:fai-1',
  referenceFastaBlobUrl: 'blob:ref-1',
  referenceId: 'ref1',
  referenceLength: 4,
  selectedIds: ['seq1'],
  selectedSubmissionIds: ['seq1'],
});

describe('recordMergerStore', () => {
  beforeEach(() => {
    recordMergerStore.getState().resetDataset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    recordMergerStore.getState().resetDataset();
  });

  it('rejects multi-sequence reference FASTA in setMergerData', async () => {
    await expect(recordMergerStore.getState().setMergerData(
      '>seq1\nACGT\n',
      '>ref1\nACGT\n>ref2\nTGCA\n',
    )).rejects.toThrow('currently supports a single reference sequence');
  });

  it('ignores concurrent runAlignment calls and revokes stale URLs when resetPipeline interrupts a run', async () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    let resolveAlignment!: (value: AlignmentResult) => void;
    const alignmentPromise = new Promise<AlignmentResult>((resolve) => {
      resolveAlignment = resolve;
    });

    const mockService = {
      dispose: vi.fn().mockResolvedValue(undefined),
      runAlignment: vi.fn().mockReturnValue(alignmentPromise),
      runConsensus: vi.fn(),
    } as unknown as RecordMergerAioliService;
    vi.spyOn(container, 'resolve').mockReturnValue(mockService);

    await recordMergerStore.getState().setMergerData('>seq1\nACGT\n', '>ref1\nACGT\n');

    const firstRun = recordMergerStore.getState().runAlignment();
    const overlappingRun = await recordMergerStore.getState().runAlignment();

    expect(overlappingRun).toBeNull();
    expect(mockService.runAlignment).toHaveBeenCalledTimes(1);

    recordMergerStore.getState().resetPipeline();
    expect(mockService.dispose).toHaveBeenCalledTimes(1);

    resolveAlignment(createAlignmentResult());
    const result = await firstRun;

    expect(result).toBeNull();
    expect(recordMergerStore.getState().alignmentResult).toBeNull();
    expect(recordMergerStore.getState().pipelineStatus).toBe(PIPELINE_STATUS.IDLE);
    expect(revokeSpy).toHaveBeenCalledWith('blob:bam-1');
    expect(revokeSpy).toHaveBeenCalledWith('blob:bai-1');
    expect(revokeSpy).toHaveBeenCalledWith('blob:ref-1');
    expect(revokeSpy).toHaveBeenCalledWith('blob:fai-1');
  });
});
