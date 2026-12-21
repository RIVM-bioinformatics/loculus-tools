// @vitest-environment node

import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { MoveDirection } from '@rivm-loculus-tools/sequence-editor-wasm';

import { EngineWorker } from './EngineWorker';

const wasmMocks = vi.hoisted(() => ({
  construct: vi.fn(),
  engine: {
    apply_aligned_fasta: vi.fn(),
    delete_at_subset: vi.fn(),
    delete_column: vi.fn(),
    delete_rows: vi.fn(),
    export_gapped_fasta: vi.fn(),
    export_ungapped_fasta: vi.fn(),
    get_alignment_width: vi.fn(),
    get_name: vi.fn(),
    get_revision: vi.fn(),
    get_sequence_count: vi.fn(),
    insert_at_subset: vi.fn(),
    load_fasta: vi.fn(),
    move_horizontal: vi.fn(),
    move_rows_down: vi.fn(),
    move_rows_grouped: vi.fn(),
    move_rows_relative: vi.fn(),
    move_rows_to_bottom: vi.fn(),
    move_rows_to_top: vi.fn(),
    move_rows_up: vi.fn(),
    mutate_base: vi.fn(),
    redo: vi.fn(),
    redo_depth: vi.fn(),
    reset: vi.fn(),
    search: vi.fn(),
    translate: vi.fn(),
    undo: vi.fn(),
    undo_depth: vi.fn(),
    update_viewport: vi.fn(),
  },
  init: vi.fn(),
}));

vi.mock('comlink', () => ({
  expose: vi.fn(),
}));

vi.mock('@rivm-loculus-tools/sequence-editor-wasm', () => ({
  default: wasmMocks.init,
  ['MoveDirection']: { ['Left']: 0, ['Right']: 1 },
  ['MsaEngine']: class {
    public apply_aligned_fasta = wasmMocks.engine.apply_aligned_fasta;
    public delete_at_subset = wasmMocks.engine.delete_at_subset;
    public delete_column = wasmMocks.engine.delete_column;
    public delete_rows = wasmMocks.engine.delete_rows;
    public export_gapped_fasta = wasmMocks.engine.export_gapped_fasta;
    public export_ungapped_fasta = wasmMocks.engine.export_ungapped_fasta;
    public get_alignment_width = wasmMocks.engine.get_alignment_width;
    public get_name = wasmMocks.engine.get_name;
    public get_revision = wasmMocks.engine.get_revision;
    public get_sequence_count = wasmMocks.engine.get_sequence_count;
    public insert_at_subset = wasmMocks.engine.insert_at_subset;
    public load_fasta = wasmMocks.engine.load_fasta;
    public move_horizontal = wasmMocks.engine.move_horizontal;
    public move_rows_down = wasmMocks.engine.move_rows_down;
    public move_rows_grouped = wasmMocks.engine.move_rows_grouped;
    public move_rows_relative = wasmMocks.engine.move_rows_relative;
    public move_rows_to_bottom = wasmMocks.engine.move_rows_to_bottom;
    public move_rows_to_top = wasmMocks.engine.move_rows_to_top;
    public move_rows_up = wasmMocks.engine.move_rows_up;
    public mutate_base = wasmMocks.engine.mutate_base;
    public redo = wasmMocks.engine.redo;
    public redo_depth = wasmMocks.engine.redo_depth;
    public reset = wasmMocks.engine.reset;
    public search = wasmMocks.engine.search;
    public translate = wasmMocks.engine.translate;
    public undo = wasmMocks.engine.undo;
    public undo_depth = wasmMocks.engine.undo_depth;
    public update_viewport = wasmMocks.engine.update_viewport;

    public constructor() {
      wasmMocks.construct();
    }
  },
}));

const revisionOperations = [
  {
    invoke: async (worker: EngineWorker) => worker.applyAlignedFasta('>a\nACGT', 7),
    method: wasmMocks.engine.apply_aligned_fasta,
    name: 'apply aligned FASTA',
  },
  {
    invoke: async (worker: EngineWorker) => worker.delete([1, 3], 5),
    method: wasmMocks.engine.delete_at_subset,
    name: 'delete at selected rows',
  },
  {
    invoke: async (worker: EngineWorker) => worker.deleteColumn(5),
    method: wasmMocks.engine.delete_column,
    name: 'delete a column',
  },
  {
    invoke: async (worker: EngineWorker) => worker.deleteRows([1, 3]),
    method: wasmMocks.engine.delete_rows,
    name: 'delete rows',
  },
  {
    invoke: async (worker: EngineWorker) => worker.insert([1, 3], 5),
    method: wasmMocks.engine.insert_at_subset,
    name: 'insert at selected rows',
  },
  {
    invoke: async (worker: EngineWorker) => worker.load('>a\nACGT'),
    method: wasmMocks.engine.load_fasta,
    name: 'load FASTA',
  },
  {
    invoke: async (worker: EngineWorker) => worker.moveRowsDown([1, 3]),
    method: wasmMocks.engine.move_rows_down,
    name: 'move rows down',
  },
  {
    invoke: async (worker: EngineWorker) => worker.moveRowsGrouped([1, 3], 5),
    method: wasmMocks.engine.move_rows_grouped,
    name: 'move rows as a group',
  },
  {
    invoke: async (worker: EngineWorker) => worker.moveRowsRelative([1, 3], -2),
    method: wasmMocks.engine.move_rows_relative,
    name: 'move rows by a relative offset',
  },
  {
    invoke: async (worker: EngineWorker) => worker.moveRowsToBottom([1, 3]),
    method: wasmMocks.engine.move_rows_to_bottom,
    name: 'move rows to the bottom',
  },
  {
    invoke: async (worker: EngineWorker) => worker.moveRowsToTop([1, 3]),
    method: wasmMocks.engine.move_rows_to_top,
    name: 'move rows to the top',
  },
  {
    invoke: async (worker: EngineWorker) => worker.moveRowsUp([1, 3]),
    method: wasmMocks.engine.move_rows_up,
    name: 'move rows up',
  },
  {
    invoke: async (worker: EngineWorker) => worker.mutate([1, 3], [2, 4], 'G'),
    method: wasmMocks.engine.mutate_base,
    name: 'mutate selected bases',
  },
] as const;

describe('EngineWorker', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    wasmMocks.init.mockResolvedValue(undefined);
    wasmMocks.engine.get_revision.mockReturnValue(0);
    wasmMocks.engine.export_gapped_fasta.mockReturnValue(new TextEncoder().encode('>a\nAC-G\n'));
    wasmMocks.engine.export_ungapped_fasta.mockReturnValue(new TextEncoder().encode('>a\nACG\n'));
    wasmMocks.engine.get_alignment_width.mockReturnValue(4);
    wasmMocks.engine.get_name.mockReturnValue('sample-1');
    wasmMocks.engine.get_sequence_count.mockReturnValue(2);
    wasmMocks.engine.undo_depth.mockReturnValue(3);
    wasmMocks.engine.redo_depth.mockReturnValue(1);
    wasmMocks.engine.redo.mockReturnValue(true);
    wasmMocks.engine.undo.mockReturnValue(true);
    wasmMocks.engine.search.mockReturnValue({
      num_matches: 1,
      positions: [{ col: 2, matrix_type: 'nucleotide', row: 1 }],
      query: 'G',
      truncated: false,
    });
    wasmMocks.engine.translate.mockReturnValue(Uint8Array.from([65, 67, 71, 84]));
    wasmMocks.engine.update_viewport.mockReturnValue([
      Uint8Array.from([65, 67, 71, 84]),
      new Uint8Array(),
    ]);
  });

  it('shares one initialization among concurrent callers and remains initialized', async () => {
    let resolveInitialization: (() => void) | undefined;
    wasmMocks.init.mockReturnValueOnce(new Promise<void>((resolve) => {
      resolveInitialization = resolve;
    }));
    const worker = new EngineWorker();

    const first = worker.initialize();
    const second = worker.initialize();

    expect(wasmMocks.init).toHaveBeenCalledOnce();
    resolveInitialization?.();
    await Promise.all([first, second]);
    await worker.initialize();

    expect(wasmMocks.init).toHaveBeenCalledOnce();
    expect(wasmMocks.construct).toHaveBeenCalledOnce();
  });

  it('retries initialization after the WASM initializer rejects', async () => {
    wasmMocks.init
      .mockRejectedValueOnce(new Error('WASM unavailable'))
      .mockResolvedValueOnce(undefined);
    const worker = new EngineWorker();

    await expect(worker.initialize()).rejects.toThrow('WASM unavailable');
    await expect(worker.meta()).resolves.toEqual({
      alignmentWidth: 4,
      redoDepth: 1,
      revision: 0,
      sequenceCount: 2,
      undoDepth: 3,
    });

    expect(wasmMocks.init).toHaveBeenCalledTimes(2);
    expect(wasmMocks.construct).toHaveBeenCalledOnce();
  });

  it.each(revisionOperations)('forwards $name and reports a changed revision', async ({ invoke, method }) => {
    wasmMocks.engine.get_revision
      .mockReturnValueOnce(4)
      .mockReturnValueOnce(5);

    await expect(invoke(new EngineWorker())).resolves.toBe(true);

    expect(method).toHaveBeenCalledOnce();
    expect(wasmMocks.engine.get_revision).toHaveBeenCalledTimes(2);
  });

  it('returns false when a revision-tracked operation makes no change', async () => {
    wasmMocks.engine.get_revision.mockReturnValue(4);

    await expect(new EngineWorker().load('>a\nACGT')).resolves.toBe(false);
  });

  it('converts row and column indexes to unsigned typed arrays and bases to character codes', async () => {
    const worker = new EngineWorker();
    wasmMocks.engine.get_revision
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(1);

    await worker.moveHorizontal([1, 3], [2, 4], MoveDirection.Left);
    expect(wasmMocks.engine.move_horizontal).toHaveBeenCalledWith(
      Uint32Array.from([1, 3]),
      Uint32Array.from([2, 4]),
      MoveDirection.Left,
    );

    wasmMocks.engine.get_revision
      .mockReturnValueOnce(1)
      .mockReturnValueOnce(2);
    await worker.mutate([1], [2], 'G');
    expect(wasmMocks.engine.mutate_base).toHaveBeenCalledWith(
      Uint32Array.from([1]),
      Uint32Array.from([2]),
      'G'.charCodeAt(0),
    );
  });

  it.each([
    ['top', { mode: 'top' }, wasmMocks.engine.move_rows_to_top],
    ['bottom', { mode: 'bottom' }, wasmMocks.engine.move_rows_to_bottom],
    ['relative', { delta: -2, mode: 'relative' }, wasmMocks.engine.move_rows_relative],
    ['grouped', { mode: 'grouped', targetRow: 4 }, wasmMocks.engine.move_rows_grouped],
  ] as const)('dispatches row movement mode %s', async (_mode, options, method) => {
    wasmMocks.engine.get_revision
      .mockReturnValueOnce(1)
      .mockReturnValueOnce(2);

    await expect(new EngineWorker().moveRows([1, 2], options)).resolves.toBe(true);

    expect(method).toHaveBeenCalledOnce();
  });

  it('exports engine bytes as gapped and ungapped FASTA text', async () => {
    const worker = new EngineWorker();

    await expect(worker.exportGappedFasta()).resolves.toBe('>a\nAC-G\n');
    await expect(worker.exportUngappedFasta()).resolves.toBe('>a\nACG\n');
    expect(wasmMocks.engine.export_gapped_fasta).toHaveBeenCalledOnce();
    expect(wasmMocks.engine.export_ungapped_fasta).toHaveBeenCalledOnce();
  });

  it('returns engine metadata, names, search results, undo, redo, and reset results', async () => {
    const worker = new EngineWorker();

    await expect(worker.meta()).resolves.toEqual({
      alignmentWidth: 4,
      redoDepth: 1,
      revision: 0,
      sequenceCount: 2,
      undoDepth: 3,
    });
    await expect(worker.name(1)).resolves.toBe('sample-1');
    await expect(worker.search('G', true)).resolves.toEqual({
      num_matches: 1,
      positions: [{ col: 2, matrix_type: 'nucleotide', row: 1 }],
      query: 'G',
      truncated: false,
    });
    await expect(worker.undo()).resolves.toBe(true);
    await expect(worker.redo()).resolves.toBe(true);
    await expect(worker.reset()).resolves.toBeUndefined();
    expect(wasmMocks.engine.search).toHaveBeenCalledWith('G', true);
    expect(wasmMocks.engine.reset).toHaveBeenCalledOnce();
  });

  it('builds a translated viewport result from the requested inclusive bounds', async () => {
    const bounds = { endCol: 3, endRow: 1, startCol: 2, startRow: 1 };

    await expect(new EngineWorker().translate(bounds, 2)).resolves.toEqual({
      bytes: Uint8Array.from([65, 67, 71, 84]),
      cols: 2,
      rows: 2,
      startCol: 2,
      startRow: 1,
    });
    expect(wasmMocks.engine.translate).toHaveBeenCalledWith(1, 1, 2, 3, 2);
  });

  it('rejects unsafe, negative, and unordered viewport bounds', async () => {
    const worker = new EngineWorker();

    await expect(worker.translate({
      endCol: 2,
      endRow: 2,
      startCol: -1,
      startRow: 0,
    }, 1)).rejects.toThrow('Viewport bounds must be non-negative safe integers');
    await expect(worker.viewport({
      endCol: 2,
      endRow: 2,
      startCol: 0.5,
      startRow: 0,
    })).rejects.toThrow('Viewport bounds must be non-negative safe integers');
    await expect(worker.viewport({
      endCol: 2,
      endRow: 0,
      startCol: 0,
      startRow: 1,
    })).rejects.toThrow('Viewport bounds must be ordered (start <= end)');
  });

  it('returns a plain viewport when no reading-frame overlay is requested', async () => {
    const bounds = { endCol: 3, endRow: 1, startCol: 0, startRow: 0 };

    await expect(new EngineWorker().viewport(bounds)).resolves.toEqual({
      bytes: Uint8Array.from([65, 67, 71, 84]),
      cols: 4,
      rows: 1,
      startCol: 0,
      startRow: 0,
    });
    expect(wasmMocks.engine.update_viewport).toHaveBeenCalledWith(0, 1, 0, 3, false, 1);
  });

  it('attaches a reading-frame overlay when requested', async () => {
    const overlay = Uint8Array.from([77, 75]);
    wasmMocks.engine.update_viewport.mockReturnValueOnce([
      Uint8Array.from([65, 67]),
      overlay,
    ]);

    await expect(new EngineWorker().viewport(
      { endCol: 1, endRow: 0, startCol: 0, startRow: 0 },
      2,
    )).resolves.toMatchObject({
      aminoAcidCodonOverlay: overlay,
      cols: 2,
      rows: 1,
    });
    expect(wasmMocks.engine.update_viewport).toHaveBeenCalledWith(0, 0, 0, 1, true, 2);
  });

  it('rejects invalid reading frames and unexpected viewport result types', async () => {
    const worker = new EngineWorker();
    const bounds = { endCol: 1, endRow: 0, startCol: 0, startRow: 0 };

    await expect(worker.viewport(bounds, 4)).rejects.toThrow('Expected overlay reading frame 1, 2, or 3');
    expect(wasmMocks.engine.update_viewport).not.toHaveBeenCalled();

    wasmMocks.engine.update_viewport.mockReturnValueOnce([new Uint8Array(), []]);
    await expect(worker.viewport(bounds)).rejects.toThrow('Expected two Uint8Arrays from the viewport engine');
  });
});
