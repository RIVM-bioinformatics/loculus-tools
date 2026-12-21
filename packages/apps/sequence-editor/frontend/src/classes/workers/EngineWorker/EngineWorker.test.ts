// @vitest-environment node
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { EngineWorker } from './EngineWorker';

const workerMocks = vi.hoisted(() => ({
  engine: {
    codon_overlay: vi.fn<(readingFrame: number) => Uint8Array>(),
    get_alignment_width: vi.fn<() => number>(),
    get_include_codon_map: vi.fn<() => boolean>(),
    get_include_translation_map: vi.fn<() => boolean>(),
    get_reading_frame: vi.fn<() => number | undefined>(),
    get_sequence_count: vi.fn<() => number>(),
    set_include_codon_map: vi.fn<(include: boolean) => void>(),
    set_include_translation_map: vi.fn<(include: boolean) => void>(),
    set_reading_frame: vi.fn<(readingFrame: number | undefined) => void>(),
    translate: vi.fn<(readingFrame: number) => Uint8Array>(),
    update_viewport: vi.fn<(startRow: number, endRow: number, startCol: number, endCol: number) => Uint8Array>(),
  },
  includeCodonMap: false,
  includeTranslationMap: false,
  readingFrame: undefined as number | undefined,
}));

vi.mock('comlink', () => ({
  expose: vi.fn(),
}));

vi.mock('@rivm-loculus-tools/sequence-editor-wasm', () => ({
  default: vi.fn(async () => {
    await Promise.resolve();
  }),
  ['MsaEngine']: class MockMsaEngine {
    public constructor() {
      Object.assign(this, workerMocks.engine);
    }
  },
}));

describe('EngineWorker viewport codon overlay', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    workerMocks.includeCodonMap = false;
    workerMocks.includeTranslationMap = false;
    workerMocks.readingFrame = undefined;
    workerMocks.engine.codon_overlay.mockReturnValue(new Uint8Array([77, 77, 77, 67, 67, 67]));
    workerMocks.engine.get_alignment_width.mockReturnValue(3);
    workerMocks.engine.get_sequence_count.mockReturnValue(2);
    workerMocks.engine.get_include_codon_map.mockImplementation(
      () => workerMocks.includeCodonMap,
    );
    workerMocks.engine.get_include_translation_map.mockImplementation(
      () => workerMocks.includeTranslationMap,
    );
    workerMocks.engine.get_reading_frame.mockImplementation(
      () => workerMocks.readingFrame,
    );
    workerMocks.engine.set_include_codon_map.mockImplementation((include) => {
      if (workerMocks.includeCodonMap !== include) {
        workerMocks.readingFrame = undefined;
      }
      workerMocks.includeCodonMap = include;
    });
    workerMocks.engine.set_include_translation_map.mockImplementation((include) => {
      if (workerMocks.includeTranslationMap !== include) {
        workerMocks.readingFrame = undefined;
      }
      workerMocks.includeTranslationMap = include;
    });
    workerMocks.engine.set_reading_frame.mockImplementation((readingFrame) => {
      workerMocks.readingFrame = readingFrame;
    });
    workerMocks.engine.translate.mockReturnValue(new Uint8Array([77, 75, 77, 75]));
    workerMocks.engine.update_viewport.mockReturnValue(new Uint8Array([65, 84, 71, 65, 84, 71]));
  });

  it('enables the translation map and returns condensed amino-acid translation', async () => {
    workerMocks.engine.get_alignment_width.mockReturnValue(6);
    const worker = new EngineWorker();
    const translation = await worker.translate({
      endCol: 1,
      endRow: 1,
      startCol: 0,
      startRow: 0,
    }, 1);

    expect(workerMocks.engine.set_include_translation_map).toHaveBeenCalledWith(true);
    expect(workerMocks.engine.set_reading_frame).toHaveBeenCalledWith(1);
    expect(workerMocks.engine.get_reading_frame).toHaveBeenCalled();
    expect(workerMocks.engine.get_include_translation_map()).toBe(true);
    expect(workerMocks.engine.translate).toHaveBeenCalledWith(1);
    expect(translation).toEqual({
      bytes: new Uint8Array([77, 75, 77, 75]),
      cols: 2,
      rows: 2,
      startCol: 0,
      startRow: 0,
    });
  });

  it('sets the translation-map flag and returns the codon overlay when requested', async () => {
    const worker = new EngineWorker();
    const viewport = await worker.viewport({
      endCol: 2,
      endRow: 1,
      startCol: 0,
      startRow: 0,
    }, 2);

    expect(workerMocks.engine.set_include_codon_map).toHaveBeenCalledWith(true);
    expect(workerMocks.engine.set_reading_frame).toHaveBeenCalledWith(2);
    expect(workerMocks.engine.get_reading_frame).toHaveBeenCalled();
    expect(workerMocks.engine.set_include_translation_map).toHaveBeenCalledWith(false);
    expect(workerMocks.engine.codon_overlay).toHaveBeenCalledWith(2);
    expect(viewport.aminoAcidCodonOverlay).toEqual(new Uint8Array([77, 77, 77, 67, 67, 67]));
    expect(viewport.bytes).toEqual(new Uint8Array([65, 84, 71, 65, 84, 71]));
  });

  it('disables the translation-map flag and skips overlay generation when not requested', async () => {
    const worker = new EngineWorker();
    const viewport = await worker.viewport({
      endCol: 2,
      endRow: 1,
      startCol: 0,
      startRow: 0,
    });

    expect(workerMocks.engine.set_include_codon_map).toHaveBeenCalledWith(false);
    expect(workerMocks.engine.set_include_translation_map).toHaveBeenCalledWith(false);
    expect(workerMocks.engine.codon_overlay).not.toHaveBeenCalled();
    expect(viewport.aminoAcidCodonOverlay).toBeUndefined();
  });

  it('slices visible columns from full-width rows and pads past the alignment width', async () => {
    workerMocks.engine.get_alignment_width.mockReturnValue(5);
    workerMocks.engine.update_viewport.mockReturnValue(
      new Uint8Array([...'ATGCATGC  '].map((character) => character.charCodeAt(0))),
    );
    const worker = new EngineWorker();
    const viewport = await worker.viewport({
      endCol: 5,
      endRow: 1,
      startCol: 2,
      startRow: 0,
    });

    expect(workerMocks.engine.update_viewport).toHaveBeenCalledWith(0, 1, 2, 5);
    expect(viewport).toEqual({
      bytes: new Uint8Array([...'GCA C   '].map((character) => character.charCodeAt(0))),
      cols: 4,
      rows: 2,
      startCol: 2,
      startRow: 0,
    });
  });
});
