// @vitest-environment node
import 'reflect-metadata';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import type {
  DataModificationResult,
  EngineMeta,
  EngineViewportResult,
  ViewportBounds,
} from '../../../models/editor.models';

import { EditorWorkerService } from './EditorWorkerService';

const mockState = vi.hoisted(() => ({
  alignerApi: {
    align: vi.fn<(fasta: string) => Promise<string>>(),
  },
  engineApi: {
    applyAlignedFasta: vi.fn<(fasta: string, expectedRevision?: number) => Promise<DataModificationResult>>(),
    exportGappedFasta: vi.fn<() => Promise<string>>(),
    meta: vi.fn<() => Promise<EngineMeta>>(),
    translate: vi.fn<(bounds: ViewportBounds, readingFrame: number) => Promise<EngineViewportResult>>(),
  },
  workerInstances: [] as Array<{ terminate: ReturnType<typeof vi.fn> }>,
}));

vi.mock('../../workers/EngineWorker?worker', () => ({
  default: class MockEngineWorker {},
}));

vi.mock('comlink', () => ({
  wrap: vi.fn((worker: unknown) => {
    if (worker && typeof worker === 'object' && 'isAlignerWorker' in worker) {
      return mockState.alignerApi;
    }
    return mockState.engineApi;
  }),
}));

vi.mock('@rivm-loculus-tools/sequence-editor-wasm', () => ({}));

describe('EditorWorkerService', () => {
  beforeEach(() => {
    mockState.workerInstances = [];
    mockState.engineApi.exportGappedFasta.mockResolvedValue('>s1\nATGC\n>s2\nAT-C\n');
    mockState.engineApi.meta.mockResolvedValue({
      alignmentWidth: 4,
      redoDepth: 0,
      revision: 7,
      sequenceCount: 2,
      undoDepth: 0,
    });
    mockState.alignerApi.align.mockResolvedValue('>s1\nATGC\n>s2\nATGC\n');
    mockState.engineApi.applyAlignedFasta.mockResolvedValue({ changed: true, revision: 8 });

    vi.stubGlobal(
      'Worker',
      class MockAlignerWorker {
        public readonly isAlignerWorker = true;
        public readonly terminate = vi.fn();

        public constructor() {
          mockState.workerInstances.push(this);
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('returns the committed result if cancellation arrives after applyAlignedFasta was dispatched', async () => {
    const service = new EditorWorkerService();
    let resolveApply: ((result: DataModificationResult) => void) | undefined;
    mockState.engineApi.applyAlignedFasta.mockImplementation(
      async () => new Promise<DataModificationResult>((resolve) => {
        resolveApply = resolve;
      }),
    );

    const realignPromise = service.realign();

    await vi.waitFor(() => {
      expect(mockState.engineApi.applyAlignedFasta).toHaveBeenCalledWith('>s1\nATGC\n>s2\nATGC\n', 7);
    });

    service.cancelRealign();
    resolveApply?.({ changed: true, revision: 8 });

    await expect(realignPromise).resolves.toEqual({ changed: true, revision: 8 });
    expect(mockState.workerInstances[0]?.terminate).toHaveBeenCalled();
  });

  it('rejects with AbortError when cancelled before applyAlignedFasta is dispatched', async () => {
    const service = new EditorWorkerService();
    let resolveAlign: ((fasta: string) => void) | undefined;
    mockState.alignerApi.align.mockImplementation(
      async () => new Promise<string>((resolve) => {
        resolveAlign = resolve;
      }),
    );

    const realignPromise = service.realign();

    await vi.waitFor(() => {
      expect(mockState.alignerApi.align).toHaveBeenCalledTimes(1);
    });

    service.cancelRealign();
    resolveAlign?.('>s1\nATGC\n>s2\nATGC\n');

    await expect(realignPromise).rejects.toMatchObject({ name: 'AbortError' });
    expect(mockState.engineApi.applyAlignedFasta).not.toHaveBeenCalled();
  });

  it('requests translations from the engine worker', async () => {
    const service = new EditorWorkerService();
    const bounds: ViewportBounds = {
      endCol: 2,
      endRow: 3,
      startCol: 1,
      startRow: 2,
    };
    const result: EngineViewportResult = {
      bytes: new Uint8Array([77, 75, 77, 75]),
      cols: 2,
      rows: 2,
      startCol: 1,
      startRow: 2,
    };
    mockState.engineApi.translate.mockResolvedValue(result);

    await expect(service.translate(bounds, 2)).resolves.toBe(result);
    expect(mockState.engineApi.translate).toHaveBeenCalledWith(bounds, 2);
  });
});
