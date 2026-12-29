// @vitest-environment node
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { MoveDirection } from '@rivm-loculus-tools/sequence-editor-wasm';

import { READING_MODE } from '../../../models/editor.models';

import { EngineWorker } from './EngineWorker';

const wasmMocks = vi.hoisted(() => ({
  construct: vi.fn(),
  engine: {
    apply_aligned_fasta: vi.fn(),
    codon_overlay: vi.fn(),
    delete_at_subset: vi.fn(),
    delete_column: vi.fn(),
    delete_rows: vi.fn(),
    export_gapped_fasta: vi.fn(),
    export_ungapped_fasta: vi.fn(),
    get_alignment_width: vi.fn(),
    get_include_codon_map: vi.fn(),
    get_name: vi.fn(),
    get_reading_frame: vi.fn(),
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
    set_include_codon_map: vi.fn(),
    set_include_translation_map: vi.fn(),
    set_reading_frame: vi.fn(),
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
    public codon_overlay = wasmMocks.engine.codon_overlay;
    public delete_at_subset = wasmMocks.engine.delete_at_subset;
    public delete_column = wasmMocks.engine.delete_column;
    public delete_rows = wasmMocks.engine.delete_rows;
    public export_gapped_fasta = wasmMocks.engine.export_gapped_fasta;
    public export_ungapped_fasta = wasmMocks.engine.export_ungapped_fasta;
    public get_alignment_width = wasmMocks.engine.get_alignment_width;
    public get_include_codon_map = wasmMocks.engine.get_include_codon_map;
    public get_name = wasmMocks.engine.get_name;
    public get_reading_frame = wasmMocks.engine.get_reading_frame;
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
    public set_include_codon_map = wasmMocks.engine.set_include_codon_map;
    public set_include_translation_map = wasmMocks.engine.set_include_translation_map;
    public set_reading_frame = wasmMocks.engine.set_reading_frame;
    public translate = wasmMocks.engine.translate;
    public undo = wasmMocks.engine.undo;
    public undo_depth = wasmMocks.engine.undo_depth;
    public update_viewport = wasmMocks.engine.update_viewport;

    public constructor() {
      wasmMocks.construct();
    }
  },
  ['ReadingMode']: {
    ['AminoAcid']: 2,
    ['AminoAcidsCondensed']: 3,
    ['Nucleotides']: 0,
    ['NucleotidesPlusAminoacids']: 1,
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
    wasmMocks.engine.get_include_codon_map.mockReturnValue(false);
    wasmMocks.engine.get_name.mockReturnValue('sample-1');
    wasmMocks.engine.get_sequence_count.mockReturnValue(2);
    wasmMocks.engine.undo_depth.mockReturnValue(3);
    wasmMocks.engine.redo_depth.mockReturnValue(1);
    wasmMocks.engine.redo.mockReturnValue({ changed: true, revision: 2 });
    wasmMocks.engine.reset.mockReturnValue({ changed: true, revision: 3 });
    wasmMocks.engine.undo.mockReturnValue({ changed: true, revision: 1 });
    wasmMocks.engine.search.mockReturnValue({
      num_matches: 1,
      positions: [{ col: 2, matrix_type: 'nucleotide', row: 1 }],
      query: 'G',
      truncated: false,
    });
    wasmMocks.engine.translate.mockReturnValue(Uint8Array.from([65, 67, 71, 84]));
    wasmMocks.engine.codon_overlay.mockReturnValue(new Uint8Array(8));
    wasmMocks.engine.update_viewport.mockReturnValue(Uint8Array.from([
      65, 67, 71, 84,
      65, 67, 71, 84,
    ]));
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

  it('reports an error if initialization completes without an engine', async () => {
    const worker = new EngineWorker();
    await worker.initialize();
    Reflect.set(worker, 'engine', null);

    await expect(worker.meta()).rejects.toThrow('Engine failed to initialize');
  });

  it.each(revisionOperations)('forwards $name and returns the engine DataModificationResult', async ({ invoke, method }) => {
    const result = { changed: true, revision: 5 };
    method.mockReturnValueOnce(result);

    await expect(invoke(new EngineWorker())).resolves.toEqual(result);

    expect(method).toHaveBeenCalledOnce();
  });

  it('returns an unchanged DataModificationResult when an operation makes no change', async () => {
    wasmMocks.engine.load_fasta.mockReturnValueOnce({ changed: false, revision: 4 });

    await expect(new EngineWorker().load('>a\nACGT')).resolves.toEqual({ changed: false, revision: 4 });
  });

  it('converts row and column indexes to unsigned typed arrays and bases to code points', async () => {
    const worker = new EngineWorker();
    wasmMocks.engine.move_horizontal.mockReturnValueOnce({ changed: true, revision: 1 });

    await expect(worker.moveHorizontal([1, 3], [2, 4], MoveDirection.Left))
      .resolves.toEqual({ changed: true, revision: 1 });
    expect(wasmMocks.engine.move_horizontal).toHaveBeenCalledWith(
      Uint32Array.from([1, 3]),
      Uint32Array.from([2, 4]),
      MoveDirection.Left,
    );

    wasmMocks.engine.mutate_base.mockReturnValueOnce({ changed: true, revision: 2 });
    await expect(worker.mutate([1], [2], 'G'))
      .resolves.toEqual({ changed: true, revision: 2 });
    expect(wasmMocks.engine.mutate_base).toHaveBeenCalledWith(
      Uint32Array.from([1]),
      Uint32Array.from([2]),
      'G'.codePointAt(0) ?? 0,
    );
  });

  it.each([
    ['top', { mode: 'top' }, wasmMocks.engine.move_rows_to_top],
    ['bottom', { mode: 'bottom' }, wasmMocks.engine.move_rows_to_bottom],
    ['relative', { delta: -2, mode: 'relative' }, wasmMocks.engine.move_rows_relative],
    ['grouped', { mode: 'grouped', targetRow: 4 }, wasmMocks.engine.move_rows_grouped],
  ] as const)('dispatches row movement mode %s', async (_mode, options, method) => {
    const result = { changed: true, revision: 2 };
    method.mockReturnValueOnce(result);

    await expect(new EngineWorker().moveRows([1, 2], options)).resolves.toEqual(result);

    expect(method).toHaveBeenCalledOnce();
  });

  it('returns an unchanged DataModificationResult for an unsupported row movement mode', async () => {
    wasmMocks.engine.get_revision.mockReturnValueOnce(6);

    await expect(new EngineWorker().moveRows([1], { mode: 'unsupported' } as never))
      .resolves.toEqual({ changed: false, revision: 6 });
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
    await expect(worker.search('G', READING_MODE.NUCLEOTIDE, 1)).resolves.toEqual({
      num_matches: 1,
      positions: [{ col: 2, matrix_type: 'nucleotide', row: 1 }],
      query: 'G',
      truncated: false,
    });
    await expect(worker.undo()).resolves.toEqual({ changed: true, revision: 1 });
    await expect(worker.redo()).resolves.toEqual({ changed: true, revision: 2 });
    await expect(worker.reset()).resolves.toEqual({ changed: true, revision: 3 });
    expect(wasmMocks.engine.search).toHaveBeenCalledWith('G', 0, 1);
    expect(wasmMocks.engine.reset).toHaveBeenCalledOnce();
  });

  it('builds a translated viewport result from the requested inclusive bounds', async () => {
    const bounds = { endCol: 10, endRow: 10, startCol: 0, startRow: 1 };
    wasmMocks.engine.get_reading_frame.mockReturnValue(2);

    await expect(new EngineWorker().translate(bounds, 2)).resolves.toEqual({
      bytes: Uint8Array.from([71, 84]),
      cols: 2,
      rows: 1,
      startCol: 0,
      startRow: 1,
    });
    expect(wasmMocks.engine.set_include_codon_map).toHaveBeenCalledWith(false);
    expect(wasmMocks.engine.set_include_translation_map).toHaveBeenCalledWith(true);
    expect(wasmMocks.engine.set_reading_frame).toHaveBeenCalledWith(2);
    expect(wasmMocks.engine.translate).toHaveBeenCalledWith(2);
  });

  it.each([
    ['fractional', { endCol: 2, endRow: 2, startCol: 0.5, startRow: 0 }],
    ['unsafe', { endCol: 2, endRow: 2, startCol: Number.MAX_SAFE_INTEGER + 1, startRow: 0 }],
    ['negative', { endCol: 2, endRow: 2, startCol: -1, startRow: 0 }],
  ])('rejects %s viewport bounds', async (_kind, bounds) => {
    await expect(new EngineWorker().translate(bounds, 1))
      .rejects.toThrow('Viewport bounds must be non-negative safe integers');
  });

  it.each([
    ['row', { endCol: 2, endRow: 0, startCol: 0, startRow: 1 }],
    ['column', { endCol: 0, endRow: 2, startCol: 1, startRow: 0 }],
  ])('rejects unordered %s bounds', async (_dimension, bounds) => {
    await expect(new EngineWorker().viewport(bounds))
      .rejects.toThrow('Viewport bounds must be ordered (start <= end)');
  });

  it.each([
    ['not an integer', 1.5],
    ['below the valid range', 0],
    ['above the valid range', 4],
  ])('rejects a reading frame that is %s', async (_description, readingFrame) => {
    await expect(new EngineWorker().translate(
      { endCol: 1, endRow: 0, startCol: 0, startRow: 0 },
      readingFrame,
    )).rejects.toThrow('Expected reading frame 1, 2, or 3');
  });

  it.each([
    [undefined, 'Reading frame has not been set'],
    [1.5, 'Expected reading frame 1, 2, or 3'],
    [0, 'Expected reading frame 1, 2, or 3'],
    [4, 'Expected reading frame 1, 2, or 3'],
  ])('rejects an invalid reading frame returned by the engine: %s', async (engineFrame, message) => {
    wasmMocks.engine.get_reading_frame.mockReturnValue(engineFrame);
    await expect(new EngineWorker().translate(
      { endCol: 1, endRow: 0, startCol: 0, startRow: 0 },
      1,
    )).rejects.toThrow(message);
  });

  it.each([
    ['rows', { endCol: 1, endRow: 5, startCol: 0, startRow: 2 }],
    ['columns', { endCol: 5, endRow: 1, startCol: 2, startRow: 0 }],
  ])('returns an empty translation when requested %s are outside the engine bounds', async (_axis, bounds) => {
    wasmMocks.engine.get_reading_frame.mockReturnValue(1);
    await expect(new EngineWorker().translate(bounds, 1)).resolves.toEqual({
      bytes: new Uint8Array(),
      cols: 0,
      rows: 0,
      startCol: bounds.startCol,
      startRow: bounds.startRow,
    });
  });

  it('rejects a translation whose byte length does not match the engine dimensions', async () => {
    wasmMocks.engine.get_reading_frame.mockReturnValue(1);
    wasmMocks.engine.translate.mockReturnValueOnce(new Uint8Array(3));
    await expect(new EngineWorker().translate(
      { endCol: 1, endRow: 0, startCol: 0, startRow: 0 },
      1,
    )).rejects.toThrow('Translation returned 3 bytes; expected 4');
  });

  it('returns a plain viewport when no reading-frame overlay is requested', async () => {
    const bounds = { endCol: 3, endRow: 1, startCol: 0, startRow: 0 };

    await expect(new EngineWorker().viewport(bounds)).resolves.toEqual({
      bytes: Uint8Array.from([65, 67, 71, 84, 65, 67, 71, 84]),
      cols: 4,
      rows: 2,
      startCol: 0,
      startRow: 0,
    });
    expect(wasmMocks.engine.set_include_translation_map).toHaveBeenCalledWith(false);
    expect(wasmMocks.engine.set_include_codon_map).toHaveBeenCalledWith(false);
    expect(wasmMocks.engine.set_reading_frame).toHaveBeenCalledWith(undefined);
    expect(wasmMocks.engine.update_viewport).toHaveBeenCalledWith(0, 1, 0, 3);
  });

  it('returns viewport columns padded with spaces beyond the alignment width', async () => {
    await expect(new EngineWorker().viewport(
      { endCol: 5, endRow: 1, startCol: 3, startRow: 0 },
    )).resolves.toEqual({
      bytes: Uint8Array.from([84, 32, 32, 84, 32, 32]),
      cols: 3,
      rows: 2,
      startCol: 3,
      startRow: 0,
    });
  });

  it('returns spaces when the entire viewport is beyond the alignment width', async () => {
    wasmMocks.engine.update_viewport.mockReturnValueOnce(Uint8Array.from([65, 67, 71, 84]));
    await expect(new EngineWorker().viewport(
      { endCol: 6, endRow: 0, startCol: 5, startRow: 0 },
    )).resolves.toEqual({
      bytes: Uint8Array.from([32, 32]),
      cols: 2,
      rows: 1,
      startCol: 5,
      startRow: 0,
    });
  });

  it('returns an empty viewport for rows beyond the loaded sequences', async () => {
    wasmMocks.engine.update_viewport.mockReturnValueOnce(new Uint8Array());
    await expect(new EngineWorker().viewport(
      { endCol: 2, endRow: 5, startCol: 0, startRow: 2 },
    )).resolves.toEqual({
      bytes: new Uint8Array(),
      cols: 3,
      rows: 0,
      startCol: 0,
      startRow: 2,
    });
  });

  it('rejects a viewport whose engine byte length does not match its full rows', async () => {
    wasmMocks.engine.update_viewport.mockReturnValueOnce(new Uint8Array(3));
    await expect(new EngineWorker().viewport(
      { endCol: 1, endRow: 0, startCol: 0, startRow: 0 },
    )).rejects.toThrow('Viewport returned 3 bytes; expected 4 full-row bytes');
  });

  it('rejects viewport dimensions whose byte length is not a safe integer', async () => {
    wasmMocks.engine.get_sequence_count.mockReturnValue(Number.MAX_SAFE_INTEGER);
    wasmMocks.engine.update_viewport.mockReturnValueOnce(new Uint8Array());
    await expect(new EngineWorker().viewport({
      endCol: 0,
      endRow: Number.MAX_SAFE_INTEGER - 1,
      startCol: 0,
      startRow: 0,
    })).rejects.toThrow('Viewport returned 0 bytes; expected');
  });

  it('attaches a reading-frame overlay when requested', async () => {
    const overlay = Uint8Array.from([77, 75, 77, 75, 77, 75, 77, 75]);
    wasmMocks.engine.update_viewport.mockReturnValueOnce(Uint8Array.from([65, 67, 71, 84]));
    wasmMocks.engine.get_include_codon_map.mockReturnValue(true);
    wasmMocks.engine.get_reading_frame.mockReturnValue(2);
    wasmMocks.engine.codon_overlay.mockReturnValueOnce(overlay);

    await expect(new EngineWorker().viewport(
      { endCol: 3, endRow: 0, startCol: 0, startRow: 0 },
      2,
    )).resolves.toMatchObject({
      aminoAcidCodonOverlay: overlay,
      cols: 4,
      rows: 1,
    });
    expect(wasmMocks.engine.set_include_codon_map).toHaveBeenCalledWith(true);
    expect(wasmMocks.engine.set_reading_frame).toHaveBeenCalledWith(2);
    expect(wasmMocks.engine.codon_overlay).toHaveBeenCalledWith(2);
  });

  it('rejects a codon overlay whose byte length does not match the alignment', async () => {
    wasmMocks.engine.update_viewport.mockReturnValueOnce(Uint8Array.from([65, 67, 71, 84]));
    wasmMocks.engine.get_include_codon_map.mockReturnValue(true);
    wasmMocks.engine.get_reading_frame.mockReturnValue(1);
    wasmMocks.engine.codon_overlay.mockReturnValueOnce(new Uint8Array(7));
    await expect(new EngineWorker().viewport(
      { endCol: 1, endRow: 0, startCol: 0, startRow: 0 },
      1,
    )).rejects.toThrow('Codon overlay returned 7 bytes; expected 8');
  });

  it('rejects an overlay when the engine has no active reading frame', async () => {
    wasmMocks.engine.update_viewport.mockReturnValueOnce(Uint8Array.from([65, 67, 71, 84]));
    wasmMocks.engine.get_include_codon_map.mockReturnValue(true);
    wasmMocks.engine.get_reading_frame.mockReturnValue(undefined);
    await expect(new EngineWorker().viewport(
      { endCol: 1, endRow: 0, startCol: 0, startRow: 0 },
      1,
    )).rejects.toThrow('Reading frame has not been set');
  });

  it('rejects invalid reading frames and unexpected viewport result types', async () => {
    const worker = new EngineWorker();
    const bounds = { endCol: 1, endRow: 0, startCol: 0, startRow: 0 };

    await expect(worker.viewport(bounds, 4)).rejects.toThrow('Expected overlay reading frame 1, 2, or 3');
    expect(wasmMocks.engine.update_viewport).not.toHaveBeenCalled();

    wasmMocks.engine.update_viewport.mockReturnValueOnce([]);
    await expect(worker.viewport(bounds)).rejects.toThrow('Expected a Uint8Array from the viewport engine');
  });
});
