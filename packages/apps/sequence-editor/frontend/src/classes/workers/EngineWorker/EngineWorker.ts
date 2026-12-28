/// <reference lib="webworker" />
import { expose } from 'comlink';
import type { MoveDirection } from '@rivm-loculus-tools/sequence-editor-wasm';
import init, {
  MsaEngine,
  ReadingMode as WasmReadingMode,
} from '@rivm-loculus-tools/sequence-editor-wasm';

import { READING_MODE } from '../../../models/editor.models';
import type {
  EngineMeta,
  EngineSearchResult,
  EngineViewportResult,
  EngineWorkerApi,
  MoveRowsOptions,
  ViewportBounds,
} from '../../../models/editor.models';

const toWasmReadingMode = (readingMode: READING_MODE): WasmReadingMode => {
  switch (readingMode) {
    case READING_MODE.AMINO_ACIDS:
      return WasmReadingMode.AminoAcid;
    case READING_MODE.AMINO_ACIDS_CONDENSED:
      return WasmReadingMode.AminoAcidsCondensed;
    case READING_MODE.NUCLEOTIDE:
      return WasmReadingMode.Nucleotides;
    case READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS:
      return WasmReadingMode.NucleotidesPlusAminoacids;
    default: {
      const exhaustiveCheck: never = readingMode;
      throw new Error(`Unsupported reading mode: ${String(exhaustiveCheck)}`);
    }
  }
};

const getReadingFrame = (engine: MsaEngine): number => {
  const readingFrame = engine.get_reading_frame();
  if (readingFrame === undefined) {
    throw new Error('Reading frame has not been set');
  }
  if (!Number.isInteger(readingFrame) || readingFrame < 1 || readingFrame > 3) {
    throw new RangeError('Expected reading frame 1, 2, or 3');
  }
  return readingFrame;
};

const getAminoAcidCodonOverlay = (engine: MsaEngine, readingFrame: number): Uint8Array => {
  const overlay = engine.codon_overlay(readingFrame);
  const expectedByteLength = engine.get_sequence_count() * engine.get_alignment_width();
  if (overlay.byteLength !== expectedByteLength) {
    throw new Error(
      `Codon overlay returned ${overlay.byteLength} bytes; expected ${expectedByteLength}`,
    );
  }
  return overlay;
};

/**
 * MSA engine Web Worker.
 *
 * This worker is the **single owner** of the `MsaEngine` WASM instance and its
 * linear memory for the lifetime of the page. All Rust calls happen here, off
 * the main thread, so FASTA parsing, structural mutations, and undo/redo
 * history never stall the React render loop.
 *
 * The class is exposed to the main thread through comlink, so every public
 * method is proxied as an asynchronous call across the worker boundary.
 */
export class EngineWorker implements EngineWorkerApi {
  private engine: MsaEngine | null = null;
  private initialization: null | Promise<void> = null;

  public async applyAlignedFasta(fasta: string, expectedRevision?: number): Promise<boolean> {
    const engine = await this.requireEngine();
    return this.runRevisionTrackedOperation(engine, () => {
      engine.apply_aligned_fasta(fasta, expectedRevision);
    });
  }

  public async delete(rows: number[], column: number): Promise<boolean> {
    const engine = await this.requireEngine();
    return this.runRevisionTrackedOperation(engine, () => {
      engine.delete_at_subset(this.toRowIndices(rows), column);
    });
  }

  public async deleteColumn(column: number): Promise<boolean> {
    const engine = await this.requireEngine();
    return this.runRevisionTrackedOperation(engine, () => {
      engine.delete_column(column);
    });
  }

  public async deleteRows(rows: number[]): Promise<boolean> {
    const engine = await this.requireEngine();
    return this.runRevisionTrackedOperation(engine, () => {
      engine.delete_rows(this.toRowIndices(rows));
    });
  }

  public async exportGappedFasta(): Promise<string> {
    const engine = await this.requireEngine();
    const bytes = engine.export_gapped_fasta();
    return new TextDecoder().decode(bytes);
  }

  public async exportUngappedFasta(): Promise<string> {
    const engine = await this.requireEngine();
    const bytes = engine.export_ungapped_fasta();
    return new TextDecoder().decode(bytes);
  }

  /**
   * Idempotently instantiates the WASM module and constructs the engine.
   * Safe to call multiple times; concurrent callers share one initialization.
   */
  public async initialize(): Promise<void> {
    if (this.engine) {
      return;
    }
    if (!this.initialization) {
      this.initialization = (async () => {
        await init(undefined);
        this.engine = new MsaEngine();
      })();
      this.initialization.catch(() => {
        this.initialization = null;
      });
    }
    await this.initialization;
  }

  public async insert(rows: number[], column: number): Promise<boolean> {
    const engine = await this.requireEngine();
    return this.runRevisionTrackedOperation(engine, () => {
      engine.insert_at_subset(this.toRowIndices(rows), column);
    });
  }

  public async load(fastaContent: string): Promise<boolean> {
    const engine = await this.requireEngine();
    return this.runRevisionTrackedOperation(engine, () => {
      engine.load_fasta(fastaContent);
    });
  }

  public async meta(): Promise<EngineMeta> {
    const engine = await this.requireEngine();
    return {
      alignmentWidth: engine.get_alignment_width(),
      redoDepth: engine.redo_depth(),
      revision: engine.get_revision(),
      sequenceCount: engine.get_sequence_count(),
      undoDepth: engine.undo_depth(),
    };
  }

  public async moveHorizontal(rows: number[], columns: number[], direction: MoveDirection): Promise<boolean> {
    const engine = await this.requireEngine();
    return this.runRevisionTrackedOperation(engine, () => {
      engine.move_horizontal(this.toRowIndices(rows), this.toRowIndices(columns), direction);
    });
  }

  public async moveRows(rows: number[], options: MoveRowsOptions): Promise<boolean> {
    switch (options.mode) {
      case 'bottom': {
        return this.moveRowsToBottom(rows);
      }
      case 'grouped': {
        return this.moveRowsGrouped(rows, options.targetRow);
      }
      case 'relative': {
        return this.moveRowsRelative(rows, options.delta);
      }
      case 'top': {
        return this.moveRowsToTop(rows);
      }
      default: {
        return false;
      }
    }
  }

  public async moveRowsDown(rows: number[]): Promise<boolean> {
    const engine = await this.requireEngine();
    return this.runRevisionTrackedOperation(engine, () => {
      engine.move_rows_down(this.toRowIndices(rows));
    });
  }

  public async moveRowsGrouped(rows: number[], targetRow: number): Promise<boolean> {
    const engine = await this.requireEngine();
    return this.runRevisionTrackedOperation(engine, () => {
      engine.move_rows_grouped(this.toRowIndices(rows), targetRow);
    });
  }

  public async moveRowsRelative(rows: number[], delta: number): Promise<boolean> {
    const engine = await this.requireEngine();
    return this.runRevisionTrackedOperation(engine, () => {
      engine.move_rows_relative(this.toRowIndices(rows), delta);
    });
  }

  public async moveRowsToBottom(rows: number[]): Promise<boolean> {
    const engine = await this.requireEngine();
    return this.runRevisionTrackedOperation(engine, () => {
      engine.move_rows_to_bottom(this.toRowIndices(rows));
    });
  }

  public async moveRowsToTop(rows: number[]): Promise<boolean> {
    const engine = await this.requireEngine();
    return this.runRevisionTrackedOperation(engine, () => {
      engine.move_rows_to_top(this.toRowIndices(rows));
    });
  }

  public async moveRowsUp(rows: number[]): Promise<boolean> {
    const engine = await this.requireEngine();
    return this.runRevisionTrackedOperation(engine, () => {
      engine.move_rows_up(this.toRowIndices(rows));
    });
  }

  public async mutate(rows: number[], columns: number[], base: string): Promise<boolean> {
    const engine = await this.requireEngine();
    return this.runRevisionTrackedOperation(engine, () => {
      engine.mutate_base(
        this.toRowIndices(rows),
        this.toRowIndices(columns),
        base.codePointAt(0) ?? 0,
      );
    });
  }

  public async name(row: number): Promise<string> {
    const engine = await this.requireEngine();
    return engine.get_name(row);
  }

  public async redo(): Promise<boolean> {
    const engine = await this.requireEngine();
    return engine.redo();
  }

  public async reset(): Promise<void> {
    const engine = await this.requireEngine();
    engine.reset();
  }

  public async search(query: string, readingMode: READING_MODE, readingFrame: number): Promise<EngineSearchResult> {
    const engine = await this.requireEngine();
    return engine.search(query, toWasmReadingMode(readingMode), readingFrame) as EngineSearchResult;
  }

  public async translate(bounds: ViewportBounds, readingFrame: number): Promise<EngineViewportResult> {
    const engine = await this.requireEngine();
    this.validateBounds(bounds);
    if (!Number.isInteger(readingFrame) || readingFrame < 1 || readingFrame > 3) {
      throw new RangeError('Expected reading frame 1, 2, or 3');
    }

    engine.set_include_codon_map(false);
    engine.set_include_translation_map(true);
    engine.set_reading_frame(readingFrame);
    const activeReadingFrame = getReadingFrame(engine);
    const translatedBytes = engine.translate(activeReadingFrame);
    const sequenceCount = engine.get_sequence_count();
    const nucleotideAlignmentWidth = engine.get_alignment_width();
    const frameOffset = Math.min(activeReadingFrame - 1, nucleotideAlignmentWidth);
    const translatedAlignmentWidth =
      Math.floor((frameOffset + 1) / 2)
      + Math.ceil((nucleotideAlignmentWidth - frameOffset) / 3);
    const endRow = Math.min(bounds.endRow, sequenceCount - 1);
    const endCol = Math.min(bounds.endCol, translatedAlignmentWidth - 1);

    if (bounds.startRow > endRow || bounds.startCol > endCol) {
      return {
        bytes: new Uint8Array(),
        cols: 0,
        rows: 0,
        startCol: bounds.startCol,
        startRow: bounds.startRow,
      };
    }

    const cols = endCol - bounds.startCol + 1;
    const rows = endRow - bounds.startRow + 1;
    const expectedByteLength = sequenceCount * translatedAlignmentWidth;
    if (translatedBytes.byteLength !== expectedByteLength) {
      throw new Error(
        `Translation returned ${translatedBytes.byteLength} bytes; expected ${expectedByteLength}`,
      );
    }

    const bytes = new Uint8Array(rows * cols);
    for (let row = 0; row < rows; row++) {
      const sourceStart = (bounds.startRow + row) * translatedAlignmentWidth + bounds.startCol;
      bytes.set(translatedBytes.subarray(sourceStart, sourceStart + cols), row * cols);
    }

    return {
      bytes,
      cols,
      rows,
      startCol: bounds.startCol,
      startRow: bounds.startRow,
    };
  }

  public async undo(): Promise<boolean> {
    const engine = await this.requireEngine();
    return engine.undo();
  }

  public async viewport(bounds: ViewportBounds, overlayReadingFrame?: number): Promise<EngineViewportResult> {
    const engine = await this.requireEngine();
    this.validateBounds(bounds);
    if (overlayReadingFrame !== undefined && ![1, 2, 3].includes(overlayReadingFrame)) {
      throw new RangeError('Expected overlay reading frame 1, 2, or 3');
    }

    engine.set_include_translation_map(false);
    engine.set_include_codon_map(overlayReadingFrame !== undefined);
    engine.set_reading_frame(overlayReadingFrame);
    const activeReadingFrame = engine.get_reading_frame();
    const bytes = engine.update_viewport(
      bounds.startRow,
      bounds.endRow,
      bounds.startCol,
      bounds.endCol,
    );
    if (!(bytes instanceof Uint8Array)) {
      throw new TypeError('Expected a Uint8Array from the viewport engine');
    }

    const viewport = this.buildViewportResult(
      bytes,
      bounds,
      engine.get_alignment_width(),
      engine.get_sequence_count(),
    );
    if (engine.get_include_codon_map()) {
      if (activeReadingFrame === undefined) {
        throw new Error('Reading frame has not been set');
      }
      viewport.aminoAcidCodonOverlay = getAminoAcidCodonOverlay(
        engine,
        activeReadingFrame,
      );
    }
    return viewport;
  }

  /** Builds a fixed-stride viewport result from the engine's returned bytes. */
  private buildViewportResult(
    bytes: Uint8Array,
    bounds: ViewportBounds,
    alignmentWidth: number,
    sequenceCount: number,
  ): EngineViewportResult {
    const columns = bounds.endCol - bounds.startCol + 1;
    const endRow = Math.min(bounds.endRow, sequenceCount - 1);
    const rows = Math.max(0, endRow - bounds.startRow + 1);
    const expectedByteLength = rows * alignmentWidth;
    if (!Number.isSafeInteger(expectedByteLength) || bytes.byteLength !== expectedByteLength) {
      throw new Error(
        `Viewport returned ${bytes.byteLength} bytes; expected ${expectedByteLength} full-row bytes`,
      );
    }

    const viewportBuffer = new Uint8Array(rows * columns);
    viewportBuffer.fill(' '.codePointAt(0) ?? 32);
    const sourceStartCol = Math.min(bounds.startCol, alignmentWidth);
    const visibleSequenceColumns = Math.min(columns, alignmentWidth - sourceStartCol);
    if (visibleSequenceColumns > 0) {
      for (let row = 0; row < rows; row++) {
        const sourceStart = row * alignmentWidth + sourceStartCol;
        viewportBuffer.set(
          bytes.subarray(sourceStart, sourceStart + visibleSequenceColumns),
          row * columns,
        );
      }
    }

    return {
      bytes: viewportBuffer,
      cols: columns,
      rows,
      startCol: bounds.startCol,
      startRow: bounds.startRow,
    };
  }

  /** Returns the initialized engine, initializing it first if necessary. */
  private async requireEngine(): Promise<MsaEngine> {
    await this.initialize();
    if (!this.engine) {
      throw new Error('Engine failed to initialize');
    }
    return this.engine;
  }

  /** Runs an engine operation and returns whether its revision changed. */
  private runRevisionTrackedOperation(engine: MsaEngine, operation: () => void): boolean {
    const beforeRevision = engine.get_revision();
    operation();
    return engine.get_revision() !== beforeRevision;
  }

  /** Converts a plain row-index list into the typed array the WASM API expects. */
  private toRowIndices(rows: number[]): Uint32Array {
    return new Uint32Array(rows);
  }

  /** Validates that viewport/translation bounds are safe, non-negative, and ordered. */
  private validateBounds(bounds: ViewportBounds): void {
    const values = [bounds.startRow, bounds.endRow, bounds.startCol, bounds.endCol];
    if (!values.every((value) => Number.isSafeInteger(value) && value >= 0)) {
      throw new Error('Viewport bounds must be non-negative safe integers');
    }
    if (bounds.startRow > bounds.endRow || bounds.startCol > bounds.endCol) {
      throw new Error('Viewport bounds must be ordered (start <= end)');
    }
  }
}

expose(new EngineWorker());
