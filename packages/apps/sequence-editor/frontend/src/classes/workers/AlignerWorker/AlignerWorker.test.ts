// @vitest-environment node

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AlignerWorker } from './AlignerWorker';

const wasmMocks = vi.hoisted(() => ({
  alignFasta: vi.fn<(fasta: string) => string>(),
  init: vi.fn<() => Promise<void>>(),
}));

vi.mock('comlink', () => ({
  expose: vi.fn(),
}));

vi.mock('@rivm-loculus-tools/sequence-editor-wasm', () => ({
  align_fasta: wasmMocks.alignFasta,
  default: wasmMocks.init,
}));

describe('AlignerWorker', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    wasmMocks.init.mockResolvedValue(undefined);
    wasmMocks.alignFasta.mockImplementation((fasta) => `aligned:${fasta}`);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('initializes WASM once for concurrent alignment requests', async () => {
    let resolveInitialization: (() => void) | undefined;
    wasmMocks.init.mockReturnValueOnce(new Promise<void>((resolve) => {
      resolveInitialization = resolve;
    }));
    const worker = new AlignerWorker();

    const firstAlignment = worker.align('>a\nACGT');
    const secondAlignment = worker.align('>b\nTGCA');

    expect(wasmMocks.init).toHaveBeenCalledOnce();
    resolveInitialization?.();

    await expect(firstAlignment).resolves.toBe('aligned:>a\nACGT');
    await expect(secondAlignment).resolves.toBe('aligned:>b\nTGCA');
    expect(wasmMocks.alignFasta).toHaveBeenNthCalledWith(1, '>a\nACGT');
    expect(wasmMocks.alignFasta).toHaveBeenNthCalledWith(2, '>b\nTGCA');
  });

  it('retries WASM initialization after a failure', async () => {
    wasmMocks.init
      .mockRejectedValueOnce(new Error('initialization failed'))
      .mockResolvedValueOnce(undefined);
    const worker = new AlignerWorker();

    await expect(worker.align('>a\nACGT')).rejects.toThrow('initialization failed');
    await expect(worker.align('>b\nTGCA')).resolves.toBe('aligned:>b\nTGCA');

    expect(wasmMocks.init).toHaveBeenCalledTimes(2);
  });

  it('propagates alignment errors after successful initialization', async () => {
    const error = new Error('alignment failed');
    wasmMocks.alignFasta.mockImplementation(() => {
      throw error;
    });

    await expect(new AlignerWorker().align('>a\nACGT')).rejects.toBe(error);
    expect(wasmMocks.init).toHaveBeenCalledOnce();
  });
});
