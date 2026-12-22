// @vitest-environment node
import 'reflect-metadata';
import { StringUtil } from '@gen-epix/ui-core/utils/StringUtil';
import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {
  EDITOR_DIRECTION,
  EDITOR_PATH_PROPERTIES_TYPE,
  MATRIX_TYPE,
  READING_MODE,
} from '../../models/editor.models';
import type {
  EditorSelection,
  EngineMeta,
} from '../../models/editor.models';
import {
  AminoAcidSymbol,
  NucleotideSymbol,
} from '../../models/palette.models';
import {
  ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE,
  ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
  DEFAULT_GRID_GEOMETRY,
} from '../../constants';

import { SequenceEditorUtil } from './SequenceEditorUtil';

const engineMeta: EngineMeta = {
  alignmentWidth: 8,
  redoDepth: 0,
  revision: 0,
  sequenceCount: 6,
  undoDepth: 0,
};

describe('SequenceEditorUtil.getDiffHighlightingResult', () => {
  it('uses the no-difference marker when the cell matches the reference', () => {
    expect(SequenceEditorUtil.getDiffHighlightingResult({
      cellCharacter: 'A',
      isEnabled: true,
      isReferenceRow: false,
      referenceCharacter: 'A',
    })).toEqual({
      kind: 'equal',
      label: NucleotideSymbol.NO_DIFF,
    });
  });

  it('leaves a differing cell unchanged', () => {
    expect(SequenceEditorUtil.getDiffHighlightingResult({
      cellCharacter: 'C',
      isEnabled: true,
      isReferenceRow: false,
      referenceCharacter: 'A',
    })).toBeNull();
  });

  it.each([undefined, ' '])('renders a gap when the reference has no data (%s)', (referenceCharacter) => {
    expect(SequenceEditorUtil.getDiffHighlightingResult({
      cellCharacter: 'A',
      isEnabled: true,
      isReferenceRow: false,
      referenceCharacter,
    })).toEqual({
      kind: 'missing',
      label: NucleotideSymbol.GAP,
    });
  });

  it('does not replace blank cells or render when diff highlighting is disabled', () => {
    expect(SequenceEditorUtil.getDiffHighlightingResult({
      cellCharacter: undefined,
      isEnabled: true,
      isReferenceRow: false,
      referenceCharacter: undefined,
    })).toBeNull();
    expect(SequenceEditorUtil.getDiffHighlightingResult({
      cellCharacter: 'A',
      isEnabled: false,
      isReferenceRow: false,
      referenceCharacter: 'A',
    })).toBeNull();
    expect(SequenceEditorUtil.getDiffHighlightingResult({
      cellCharacter: 'A',
      isEnabled: true,
      isReferenceRow: true,
      referenceCharacter: 'A',
    })).toBeNull();
    expect(SequenceEditorUtil.getDiffHighlightingResult({
      cellCharacter: ' ',
      isEnabled: true,
      isReferenceRow: false,
      referenceCharacter: undefined,
    })).toBeNull();
  });
});

describe('SequenceEditorUtil.shouldClearSelectionOnReadingModeChange', () => {
  it.each([
    {
      expected: true,
      label: 'cell',
      nextReadingMode: READING_MODE.AMINO_ACIDS,
      readingMode: READING_MODE.NUCLEOTIDE,
      selection: { cells: { endCol: 2, endRow: 1, startCol: 1, startRow: 0 } },
    },
    {
      expected: true,
      label: 'column',
      nextReadingMode: READING_MODE.AMINO_ACIDS,
      readingMode: READING_MODE.NUCLEOTIDE,
      selection: { cols: [1, 2] },
    },
    {
      expected: false,
      label: 'row',
      nextReadingMode: READING_MODE.AMINO_ACIDS,
      readingMode: READING_MODE.NUCLEOTIDE,
      selection: { rows: [1, 2] },
    },
    {
      expected: false,
      label: 'empty column',
      nextReadingMode: READING_MODE.AMINO_ACIDS,
      readingMode: READING_MODE.NUCLEOTIDE,
      selection: { cols: [] },
    },
    {
      expected: false,
      label: 'cell with no mode change',
      nextReadingMode: READING_MODE.NUCLEOTIDE,
      readingMode: READING_MODE.NUCLEOTIDE,
      selection: { cells: { endCol: 2, endRow: 1, startCol: 1, startRow: 0 } },
    },
    {
      expected: false,
      label: 'no selection',
      nextReadingMode: READING_MODE.AMINO_ACIDS,
      readingMode: READING_MODE.NUCLEOTIDE,
      selection: null,
    },
  ] satisfies Array<{
    expected: boolean;
    label: string;
    nextReadingMode: READING_MODE;
    readingMode: READING_MODE;
    selection: EditorSelection | null;
  }>)('returns $expected for a $label selection', ({ expected, nextReadingMode, readingMode, selection }) => {
    expect(SequenceEditorUtil.shouldClearSelectionOnReadingModeChange({
      nextReadingMode,
      readingMode,
      selection,
    })).toBe(expected);
  });
});

describe('SequenceEditorUtil.getSelectedFasta', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('copies the selected cell rectangle with a generated UUID header for each row', () => {
    vi.spyOn(StringUtil, 'createUuid')
      .mockReturnValueOnce('first-uuid')
      .mockReturnValueOnce('second-uuid');

    expect(SequenceEditorUtil.getSelectedFasta('>first\nACGT\n>second\nTGCA', {
      cells: {
        endCol: 2,
        endRow: 1,
        startCol: 1,
        startRow: 0,
      },
    })).toBe('>first-uuid\nCG\n>second-uuid\nGC\n');
  });

  it('copies full sequences when rows are selected', () => {
    vi.spyOn(StringUtil, 'createUuid').mockReturnValue('selected-uuid');

    expect(SequenceEditorUtil.getSelectedFasta('>first\nACGT\n>second\nTGCA', {
      rows: [1],
    })).toBe('>selected-uuid\nTGCA\n');
  });

  it('copies selected columns from every sequence in column order', () => {
    vi.spyOn(StringUtil, 'createUuid')
      .mockReturnValueOnce('first-uuid')
      .mockReturnValueOnce('second-uuid');

    expect(SequenceEditorUtil.getSelectedFasta('>first\nACGT\n>second\nTGCA', {
      cols: [3, 1],
    })).toBe('>first-uuid\nCT\n>second-uuid\nGA\n');
  });

  it.each<EditorSelection | null>([null, { rows: [] }, { cols: [] }])('returns an empty string when nothing is selected', (selection) => {
    expect(SequenceEditorUtil.getSelectedFasta('>first\nACGT', selection)).toBe('');
  });

  it('throws when the engine FASTA cannot be parsed', () => {
    expect(() => SequenceEditorUtil.getSelectedFasta('ACGT', { rows: [0] })).toThrow(
      'FASTA sequence data appeared before its first header.',
    );
  });
});

describe('SequenceEditorUtil.drawCanvas reference-row controls', () => {
  it.each([
    {
      expectedArcCalls: 2,
      expectedLabelX: 26,
      expectedPathTypes: [
        EDITOR_PATH_PROPERTIES_TYPE.REFERENCE_ROW_BUTTON,
        EDITOR_PATH_PROPERTIES_TYPE.LABEL,
      ],
      isEnabled: true,
    },
    {
      expectedArcCalls: 0,
      expectedLabelX: 8,
      expectedPathTypes: [EDITOR_PATH_PROPERTIES_TYPE.LABEL],
      isEnabled: false,
    },
  ])('renders radio controls only when diff highlighting is enabled', ({
    expectedArcCalls,
    expectedLabelX,
    expectedPathTypes,
    isEnabled,
  }) => {
    class MockPath2D {
      public closePath = vi.fn();
      public rect = vi.fn();
    }

    vi.stubGlobal('Path2D', MockPath2D);
    const context = {
      arc: vi.fn(),
      beginPath: vi.fn(),
      clearRect: vi.fn(),
      clip: vi.fn(),
      fill: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(),
      lineTo: vi.fn(),
      measureText: vi.fn(() => ({ width: 0 })),
      moveTo: vi.fn(),
      rect: vi.fn(),
      restore: vi.fn(),
      save: vi.fn(),
      setTransform: vi.fn(),
      stroke: vi.fn(),
      translate: vi.fn(),
    };
    const canvasElement = {
      getContext: () => context,
      height: 100,
      width: 400,
    } as unknown as HTMLCanvasElement;

    const editorAssembly = SequenceEditorUtil.drawCanvas({
      aminoAcidPalette: ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE,
      canvasElement,
      devicePixelRatio: 1,
      diffHighlightingReferenceRow: 0,
      geometry: DEFAULT_GRID_GEOMETRY,
      isDiffHighlightingEnabled: isEnabled,
      meta: {
        alignmentWidth: 0,
        redoDepth: 0,
        revision: 0,
        sequenceCount: 1,
        undoDepth: 0,
      },
      nucleotidePalette: ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
      rowNames: ['sequence'],
      rowNamesStartRow: 0,
      scrollLeft: 0,
      scrollTop: 0,
      searchResult: null,
      searchResultHighlightedIndex: null,
      selection: null,
      viewport: {
        bytes: new Uint8Array(),
        cols: 0,
        rows: 1,
        startCol: 0,
        startRow: 0,
      },
      viewportHeight: 100,
      viewportWidth: 400,
    });

    expect(Array.from(editorAssembly.labels.pathPropertiesMap.values()).map(({ type }) => type)).toEqual(expectedPathTypes);
    expect(context.arc).toHaveBeenCalledTimes(expectedArcCalls);
    expect(context.fillText).toHaveBeenCalledWith(expect.stringContaining('sequence'), expectedLabelX, 37);
  });
});

describe('SequenceEditorUtil.drawCanvas cell text', () => {
  it('uses the intended font for cells on the initial render', () => {
    class MockPath2D {
      public closePath = vi.fn();
      public rect = vi.fn();
    }

    vi.stubGlobal('Path2D', MockPath2D);
    let currentFont = '10px sans-serif';
    const textFonts: string[] = [];
    const context = {
      arc: vi.fn(),
      beginPath: vi.fn(),
      clearRect: vi.fn(),
      clip: vi.fn(),
      fill: vi.fn(),
      fillRect: vi.fn(),
      fillText: vi.fn(() => {
        textFonts.push(currentFont);
      }),
      get font() {
        return currentFont;
      },
      set font(value: string) {
        currentFont = value;
      },
      lineTo: vi.fn(),
      measureText: vi.fn(() => ({ width: 0 })),
      moveTo: vi.fn(),
      rect: vi.fn(),
      restore: vi.fn(),
      save: vi.fn(),
      setTransform: vi.fn(),
      stroke: vi.fn(),
      translate: vi.fn(),
    };
    const canvasElement = {
      getContext: () => context,
      height: 100,
      width: 400,
    } as unknown as HTMLCanvasElement;

    SequenceEditorUtil.drawCanvas({
      aminoAcidPalette: ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE,
      canvasElement,
      devicePixelRatio: 1,
      geometry: DEFAULT_GRID_GEOMETRY,
      meta: {
        alignmentWidth: 1,
        redoDepth: 0,
        revision: 0,
        sequenceCount: 1,
        undoDepth: 0,
      },
      nucleotidePalette: ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
      rowNames: ['sequence'],
      rowNamesStartRow: 0,
      scrollLeft: 0,
      scrollTop: 0,
      searchResult: null,
      searchResultHighlightedIndex: null,
      selection: null,
      viewport: {
        bytes: new Uint8Array([65]),
        cols: 1,
        rows: 1,
        startCol: 0,
        startRow: 0,
      },
      viewportHeight: 100,
      viewportWidth: 400,
    });

    expect(textFonts).toEqual(['12px monospace', '12px monospace']);
  });

  it('highlights equal amino acids across all three underlying cells', () => {
    class MockPath2D {
      public closePath = vi.fn();
      public rect = vi.fn();
    }

    vi.stubGlobal('Path2D', MockPath2D);
    let fillStyle = '';
    const cellBackgrounds: Array<{ color: string; x: number }> = [];
    const cellLabels: Array<{ label: string; x: number }> = [];
    const context = {
      arc: vi.fn(),
      beginPath: vi.fn(),
      clearRect: vi.fn(),
      clip: vi.fn(),
      fill: vi.fn(),
      fillRect: vi.fn((x: number, y: number) => {
        if (y === 48 && x >= 304 && x < 412) {
          cellBackgrounds.push({ color: fillStyle, x });
        }
      }),
      get fillStyle() {
        return fillStyle;
      },
      set fillStyle(value: string) {
        fillStyle = value;
      },
      fillText: vi.fn((label: string, x: number, y: number) => {
        if (y === 59 && x >= 313 && x < 412) {
          cellLabels.push({ label, x });
        }
      }),
      lineTo: vi.fn(),
      measureText: vi.fn(() => ({ width: 0 })),
      moveTo: vi.fn(),
      rect: vi.fn(),
      restore: vi.fn(),
      save: vi.fn(),
      setTransform: vi.fn(),
      stroke: vi.fn(),
      translate: vi.fn(),
    };
    const canvasElement = {
      getContext: () => context,
      height: 100,
      width: 500,
    } as unknown as HTMLCanvasElement;
    const aminoAcidCodonOverlay = Uint8Array.from('MMMKKKMMMPPP', (character) => character.charCodeAt(0));
    const referenceResult = {
      aminoAcidCodonOverlay,
      bytes: Uint8Array.from('ATGAAA', (character) => character.charCodeAt(0)),
      cols: 6,
      rows: 1,
      startCol: 0,
      startRow: 0,
    };

    SequenceEditorUtil.drawCanvas({
      aminoAcidPalette: ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE,
      canvasElement,
      devicePixelRatio: 1,
      diffHighlightingReferenceRow: 0,
      diffHighlightingReferenceRowResult: referenceResult,
      geometry: DEFAULT_GRID_GEOMETRY,
      isDiffHighlightingEnabled: true,
      meta: {
        alignmentWidth: 6,
        redoDepth: 0,
        revision: 0,
        sequenceCount: 2,
        undoDepth: 0,
      },
      nucleotidePalette: ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
      readingFrame: 1,
      readingMode: READING_MODE.AMINO_ACIDS,
      rowNames: ['reference', 'sequence'],
      rowNamesStartRow: 0,
      scrollLeft: 0,
      scrollTop: 0,
      searchResult: null,
      searchResultHighlightedIndex: null,
      selection: null,
      viewport: {
        aminoAcidCodonOverlay,
        bytes: Uint8Array.from('ATGAAAATGCCC', (character) => character.charCodeAt(0)),
        cols: 6,
        rows: 2,
        startCol: 0,
        startRow: 0,
      },
      viewportHeight: 100,
      viewportWidth: 500,
    });

    expect(cellBackgrounds).toEqual([
      { color: ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE.paletteColors[AminoAcidSymbol.NO_DIFF].background, x: 304 },
      { color: ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE.paletteColors[AminoAcidSymbol.NO_DIFF].background, x: 322 },
      { color: ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE.paletteColors[AminoAcidSymbol.NO_DIFF].background, x: 340 },
      { color: ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE.paletteColors[AminoAcidSymbol.P].background, x: 358 },
      { color: ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE.paletteColors[AminoAcidSymbol.P].background, x: 376 },
      { color: ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE.paletteColors[AminoAcidSymbol.P].background, x: 394 },
    ]);
    expect(cellLabels).toEqual([
      { label: '', x: 313 },
      { label: '•', x: 331 },
      { label: '', x: 349 },
      { label: '', x: 367 },
      { label: 'P', x: 385 },
      { label: '', x: 403 },
    ]);
    expect(cellLabels.filter(({ label }) => label === '•')).toHaveLength(1);
  });
});

describe('SequenceEditorUtil.getPostDeleteRowsSelection', () => {
  it('selects the rows that move into the deleted selection block', () => {
    expect(SequenceEditorUtil.getPostDeleteRowsSelection({ rows: [1, 3] }, 5)).toEqual({ rows: [1, 2] });
  });

  it('keeps the selection within the remaining rows when deleting at the end', () => {
    expect(SequenceEditorUtil.getPostDeleteRowsSelection({ rows: [3, 4] }, 5)).toEqual({ rows: [2] });
  });

  it('clears the selection when all rows are deleted', () => {
    expect(SequenceEditorUtil.getPostDeleteRowsSelection({ rows: [0, 1] }, 2)).toBeNull();
  });
});

describe('SequenceEditorUtil.getMovedReferenceRowIndex', () => {
  it.each([
    {
      direction: EDITOR_DIRECTION.UP,
      expectedRow: 1,
      moveToEnd: false,
      referenceRow: 2,
      rowsToMove: [2],
      sequenceCount: 6,
    },
    {
      direction: EDITOR_DIRECTION.UP,
      expectedRow: 1,
      moveToEnd: false,
      referenceRow: 0,
      rowsToMove: [1],
      sequenceCount: 6,
    },
    {
      direction: EDITOR_DIRECTION.DOWN,
      expectedRow: 0,
      moveToEnd: false,
      referenceRow: 1,
      rowsToMove: [0],
      sequenceCount: 6,
    },
    {
      direction: EDITOR_DIRECTION.UP,
      expectedRow: 4,
      moveToEnd: true,
      referenceRow: 3,
      rowsToMove: [2, 4],
      sequenceCount: 6,
    },
    {
      direction: EDITOR_DIRECTION.DOWN,
      expectedRow: 2,
      moveToEnd: true,
      referenceRow: 4,
      rowsToMove: [1, 3],
      sequenceCount: 6,
    },
  ])('tracks the reference row through row moves: $direction, moveToEnd=$moveToEnd', ({
    direction,
    expectedRow,
    moveToEnd,
    referenceRow,
    rowsToMove,
    sequenceCount,
  }) => {
    expect(SequenceEditorUtil.getMovedReferenceRowIndex(
      referenceRow,
      rowsToMove,
      direction,
      sequenceCount,
      moveToEnd,
    )).toBe(expectedRow);
  });
});

describe('SequenceEditorUtil.getSingleSelectedRow', () => {
  it('returns the row index only when exactly one row is selected', () => {
    expect(SequenceEditorUtil.getSingleSelectedRow({ rows: [3] })).toBe(3);
    expect(SequenceEditorUtil.getSingleSelectedRow(null)).toBeUndefined();
    expect(SequenceEditorUtil.getSingleSelectedRow({ rows: [] })).toBeUndefined();
    expect(SequenceEditorUtil.getSingleSelectedRow({ rows: [2, 3] })).toBeUndefined();
    expect(SequenceEditorUtil.getSingleSelectedRow({ cells: { endCol: 2, endRow: 3, startCol: 1, startRow: 2 } })).toBeUndefined();
  });
});

describe('SequenceEditorUtil.getShiftClickSelection', () => {
  it('extends a selected row range from its original anchor', () => {
    expect(SequenceEditorUtil.getShiftClickSelection({
      currentSelection: { rows: [2] },
      endPath: { row: 5, type: EDITOR_PATH_PROPERTIES_TYPE.LABEL },
      startPath: { row: 2, type: EDITOR_PATH_PROPERTIES_TYPE.LABEL },
    })).toEqual({ rows: [2, 3, 4, 5] });
  });

  it('extends a selected column range from its original anchor', () => {
    expect(SequenceEditorUtil.getShiftClickSelection({
      currentSelection: { cols: [3] },
      endPath: { col: 1, type: EDITOR_PATH_PROPERTIES_TYPE.RULER },
      startPath: { col: 3, type: EDITOR_PATH_PROPERTIES_TYPE.RULER },
    })).toEqual({ cols: [1, 2, 3] });
  });

  it('does not expand a selection using an anchor from another selection type', () => {
    expect(SequenceEditorUtil.getShiftClickSelection({
      currentSelection: { rows: [2] },
      endPath: { row: 5, type: EDITOR_PATH_PROPERTIES_TYPE.LABEL },
      startPath: { col: 2, type: EDITOR_PATH_PROPERTIES_TYPE.RULER },
    })).toBeUndefined();
  });
});

describe('SequenceEditorUtil.getExpandedSelection', () => {
  it.each([
    [
      EDITOR_DIRECTION.LEFT,
      { endCol: 2, endRow: 2, startCol: 1, startRow: 2 },
      { endCol: 2, endRow: 2, startCol: 0, startRow: 2 },
    ],
    [
      EDITOR_DIRECTION.RIGHT,
      { endCol: 3, endRow: 2, startCol: 2, startRow: 2 },
      { endCol: 4, endRow: 2, startCol: 2, startRow: 2 },
    ],
    [
      EDITOR_DIRECTION.UP,
      { endCol: 2, endRow: 2, startCol: 2, startRow: 1 },
      { endCol: 2, endRow: 2, startCol: 2, startRow: 0 },
    ],
    [
      EDITOR_DIRECTION.DOWN,
      { endCol: 2, endRow: 3, startCol: 2, startRow: 2 },
      { endCol: 2, endRow: 4, startCol: 2, startRow: 2 },
    ],
  ] as const)('expands a cell selection in direction %s', (direction, currentCells, expectedCells) => {
    const initialCells = {
      endCol: 3,
      endRow: 3,
      startCol: 2,
      startRow: 2,
    };

    expect(SequenceEditorUtil.getExpandedSelection(
      { cells: currentCells },
      { cells: initialCells },
      direction,
      engineMeta,
    )).toEqual({ cells: expectedCells });
  });

  it('returns null when a cell selection cannot expand past a boundary or lacks its anchor', () => {
    const topLeftCell = { endCol: 0, endRow: 0, startCol: 0, startRow: 0 };
    const bottomRightCell = { endCol: 7, endRow: 5, startCol: 7, startRow: 5 };

    expect(SequenceEditorUtil.getExpandedSelection(
      { cells: topLeftCell },
      { cells: topLeftCell },
      EDITOR_DIRECTION.LEFT,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getExpandedSelection(
      { cells: bottomRightCell },
      { cells: bottomRightCell },
      EDITOR_DIRECTION.RIGHT,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getExpandedSelection(
      { cells: topLeftCell },
      { cells: topLeftCell },
      EDITOR_DIRECTION.UP,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getExpandedSelection(
      { cells: bottomRightCell },
      { cells: bottomRightCell },
      EDITOR_DIRECTION.DOWN,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getExpandedSelection(
      { cells: topLeftCell },
      { rows: [0] },
      EDITOR_DIRECTION.RIGHT,
      engineMeta,
    )).toBeNull();
  });

  it('expands and contracts column selections while keeping row selections unchanged', () => {
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [2] },
      { cols: [2] },
      EDITOR_DIRECTION.LEFT,
      engineMeta,
    )).toEqual({ cols: [1, 2] });
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [2] },
      { cols: [2] },
      EDITOR_DIRECTION.RIGHT,
      engineMeta,
    )).toEqual({ cols: [2, 3] });
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [2, 3] },
      { cols: [2] },
      EDITOR_DIRECTION.LEFT,
      engineMeta,
    )).toEqual({ cols: [2] });
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [1, 2] },
      { cols: [2] },
      EDITOR_DIRECTION.RIGHT,
      engineMeta,
    )).toEqual({ cols: [2] });
    expect(SequenceEditorUtil.getExpandedSelection(
      { rows: [2, 3] },
      { rows: [2] },
      EDITOR_DIRECTION.UP,
      engineMeta,
    )).toEqual({ rows: [2, 3] });
  });
});

describe('SequenceEditorUtil row movement selection helpers', () => {
  it('moves row and cell selections to either end of the sequence list', () => {
    expect(SequenceEditorUtil.getMovedRowsEndSelection(
      { rows: [2, 4] },
      EDITOR_DIRECTION.UP,
      engineMeta,
    )).toEqual({ rows: [0, 1] });
    expect(SequenceEditorUtil.getMovedRowsEndSelection(
      { cells: { endCol: 4, endRow: 3, startCol: 2, startRow: 2 } },
      EDITOR_DIRECTION.DOWN,
      engineMeta,
    )).toEqual({ cells: { endCol: 4, endRow: 5, startCol: 2, startRow: 4 } });
    expect(SequenceEditorUtil.getMovedRowsEndSelection({ rows: [1] }, EDITOR_DIRECTION.UP, null)).toBeNull();
    expect(SequenceEditorUtil.getMovedRowsGroupedSelection(null, 0, engineMeta)).toBeNull();
    expect(SequenceEditorUtil.getMovedRowsGroupedSelection({ cols: [1] }, 0, engineMeta)).toBeNull();
  });

  it('moves selected rows relatively and leaves boundary selections unchanged', () => {
    expect(SequenceEditorUtil.getMovedRowsRelativeSelection(
      { cells: { endCol: 3, endRow: 3, startCol: 1, startRow: 2 } },
      EDITOR_DIRECTION.UP,
      engineMeta,
    )).toEqual({ cells: { endCol: 3, endRow: 2, startCol: 1, startRow: 1 } });
    expect(SequenceEditorUtil.getMovedRowsRelativeSelection(
      { rows: [2, 4] },
      EDITOR_DIRECTION.DOWN,
      engineMeta,
    )).toEqual({ rows: [3, 5] });
    expect(SequenceEditorUtil.getMovedRowsRelativeSelection(
      { rows: [0, 1] },
      EDITOR_DIRECTION.UP,
      engineMeta,
    )).toEqual({ rows: [0, 1] });
    expect(SequenceEditorUtil.getMovedRowsRelativeSelection(
      { rows: [1, 2] },
      EDITOR_DIRECTION.LEFT,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getMovedRowsRelativeSelection(null, EDITOR_DIRECTION.UP, engineMeta)).toBeNull();
  });

  it('moves cell and column selections within alignment bounds', () => {
    expect(SequenceEditorUtil.getMovedSelection(
      { cells: { endCol: 3, endRow: 2, startCol: 2, startRow: 1 } },
      EDITOR_DIRECTION.LEFT,
      engineMeta,
    )).toEqual({ cells: { endCol: 2, endRow: 2, startCol: 1, startRow: 1 } });
    expect(SequenceEditorUtil.getMovedSelection(
      { cols: [2, 4] },
      EDITOR_DIRECTION.RIGHT,
      engineMeta,
    )).toEqual({ cols: [3, 5] });
    expect(SequenceEditorUtil.getMovedSelection(
      { rows: [1, 2] },
      EDITOR_DIRECTION.DOWN,
      engineMeta,
    )).toEqual({ rows: [2, 3] });
    expect(SequenceEditorUtil.getMovedSelection(
      { cols: [0] },
      EDITOR_DIRECTION.LEFT,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getMovedSelection(
      { cells: { endCol: 7, endRow: 2, startCol: 7, startRow: 1 } },
      EDITOR_DIRECTION.RIGHT,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getMovedSelection(
      { rows: [1] },
      EDITOR_DIRECTION.LEFT,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getMovedSelection({ rows: [1] }, EDITOR_DIRECTION.UP, null)).toBeNull();
  });
});

describe('SequenceEditorUtil.getMutateArguments', () => {
  it('expands cell, column, and row selections to their affected cells', () => {
    expect(SequenceEditorUtil.getMutateArguments(
      { cells: { endCol: 3, endRow: 2, startCol: 2, startRow: 1 } },
      engineMeta,
      1,
    )).toEqual({ columns: [3, 4], rows: [1, 2] });
    expect(SequenceEditorUtil.getMutateArguments(
      { cols: [1, 4] },
      engineMeta,
      -1,
    )).toEqual({ columns: [0, 3], rows: [0, 1, 2, 3, 4, 5] });
    expect(SequenceEditorUtil.getMutateArguments(
      { rows: [3, 5] },
      engineMeta,
      2,
    )).toEqual({ columns: [2, 3, 4, 5, 6, 7, 8, 9], rows: [3, 5] });
    expect(SequenceEditorUtil.getMutateArguments(null, engineMeta)).toBeUndefined();
  });
});

describe('SequenceEditorUtil post-edit selection helpers', () => {
  it('moves row and cell selections down by the number of pasted FASTA records', () => {
    const insertedFasta = '>new-a\nAAAA\n>new-b\nCCCC';

    expect(SequenceEditorUtil.getPostPasteSequencesSelection({ rows: [2] }, insertedFasta)).toEqual({ rows: [4] });
    expect(SequenceEditorUtil.getPostPasteSequencesSelection(
      { cells: { endCol: 3, endRow: 2, startCol: 1, startRow: 1 } },
      insertedFasta,
    )).toEqual({ cells: { endCol: 3, endRow: 4, startCol: 1, startRow: 3 } });
    expect(SequenceEditorUtil.getPostPasteSequencesSelection({ cols: [1, 2] }, insertedFasta)).toEqual({ cols: [1, 2] });
    expect(SequenceEditorUtil.getPostPasteSequencesSelection(null, insertedFasta)).toBeNull();
  });

  it('advances editable selections after left or right insertion without crossing the left boundary', () => {
    expect(SequenceEditorUtil.getPostUpsertSelection(
      { cells: { endCol: 3, endRow: 2, startCol: 2, startRow: 1 } },
      EDITOR_DIRECTION.RIGHT,
    )).toEqual({ cells: { endCol: 4, endRow: 2, startCol: 3, startRow: 1 } });
    expect(SequenceEditorUtil.getPostUpsertSelection(
      { cells: { endCol: 1, endRow: 2, startCol: 0, startRow: 1 } },
      EDITOR_DIRECTION.LEFT,
    )).toEqual({ cells: { endCol: 1, endRow: 2, startCol: 0, startRow: 1 } });
    expect(SequenceEditorUtil.getPostUpsertSelection(
      { cols: [2, 4] },
      EDITOR_DIRECTION.LEFT,
    )).toEqual({ cols: [1, 3] });
    expect(SequenceEditorUtil.getPostUpsertSelection(
      { cols: [0, 1] },
      EDITOR_DIRECTION.LEFT,
    )).toEqual({ cols: [0, 1] });
    expect(SequenceEditorUtil.getPostUpsertSelection(
      { rows: [2] },
      EDITOR_DIRECTION.RIGHT,
    )).toEqual({ rows: [2] });
    expect(SequenceEditorUtil.getPostUpsertSelection(
      { cells: { endCol: 1, endRow: 1, startCol: 1, startRow: 1 } },
      EDITOR_DIRECTION.DOWN,
    )).toEqual({ cells: { endCol: 1, endRow: 1, startCol: 1, startRow: 1 } });
    expect(SequenceEditorUtil.getPostUpsertSelection(null, EDITOR_DIRECTION.RIGHT)).toBeNull();
  });

  it('returns rows only when a row movement can change their position', () => {
    expect(SequenceEditorUtil.getRowsToMove({ rows: [1, 3] }, EDITOR_DIRECTION.UP, engineMeta)).toEqual([1, 3]);
    expect(SequenceEditorUtil.getRowsToMove(
      { cells: { endCol: 3, endRow: 3, startCol: 2, startRow: 2 } },
      EDITOR_DIRECTION.DOWN,
      engineMeta,
    )).toEqual([2, 3]);
    expect(SequenceEditorUtil.getRowsToMove({ rows: [0, 1] }, EDITOR_DIRECTION.UP, engineMeta)).toBeUndefined();
    expect(SequenceEditorUtil.getRowsToMove({ rows: [4, 5] }, EDITOR_DIRECTION.DOWN, engineMeta)).toBeUndefined();
    expect(SequenceEditorUtil.getRowsToMove({ rows: [0, 1, 2, 3, 4, 5] }, EDITOR_DIRECTION.UP, engineMeta)).toBeUndefined();
    expect(SequenceEditorUtil.getRowsToMove({ cols: [0] }, EDITOR_DIRECTION.DOWN, engineMeta)).toBeUndefined();
  });
});

describe('SequenceEditorUtil path and upsert helpers', () => {
  it('derives selections from compatible ruler, cell, and label paths', () => {
    expect(SequenceEditorUtil.getSelectionFromPathProperties({
      endPath: { col: 4, row: 1, type: EDITOR_PATH_PROPERTIES_TYPE.CELL },
      startPath: { col: 2, type: EDITOR_PATH_PROPERTIES_TYPE.RULER },
    })).toEqual({ cols: [2, 3, 4] });
    expect(SequenceEditorUtil.getSelectionFromPathProperties({
      endPath: { col: 1, row: 2, type: EDITOR_PATH_PROPERTIES_TYPE.CELL },
      startPath: { col: 3, row: 4, type: EDITOR_PATH_PROPERTIES_TYPE.CELL },
    })).toEqual({ cells: { endCol: 3, endRow: 4, startCol: 1, startRow: 2 } });
    expect(SequenceEditorUtil.getSelectionFromPathProperties({
      endPath: { row: 5, type: EDITOR_PATH_PROPERTIES_TYPE.LABEL },
      startPath: { row: 2, type: EDITOR_PATH_PROPERTIES_TYPE.LABEL },
    })).toEqual({ rows: [2, 3, 4, 5] });
    expect(SequenceEditorUtil.getSelectionFromPathProperties({
      endPath: { type: EDITOR_PATH_PROPERTIES_TYPE.DIVIDER },
      startPath: { type: EDITOR_PATH_PROPERTIES_TYPE.DIVIDER },
    })).toBeUndefined();
  });

  it('builds upsert coordinates from cell, column, and row selections', () => {
    expect(SequenceEditorUtil.getUpsertArguments(
      { cells: { endCol: 4, endRow: 2, startCol: 2, startRow: 1 } },
      engineMeta,
      -1,
    )).toEqual({ col: 1, rows: [1, 2] });
    expect(SequenceEditorUtil.getUpsertArguments(
      { cols: [3, 5] },
      engineMeta,
      1,
    )).toEqual({ col: 4, rows: [0, 1, 2, 3, 4, 5] });
    expect(SequenceEditorUtil.getUpsertArguments(
      { rows: [2, 4] },
      engineMeta,
    )).toEqual({ col: 0, rows: [2, 4] });
    expect(SequenceEditorUtil.getUpsertArguments(null, engineMeta)).toBeUndefined();
  });
});

describe('SequenceEditorUtil viewport and scroll helpers', () => {
  it('keeps visible and cached grid bounds within the alignment', () => {
    const geometry = {
      cellHeight: 5,
      cellWidth: 10,
      dividerWidth: 2,
      labelWidth: 20,
      numOverscanCols: 1,
      numOverscanRows: 2,
      rulerHeight: 5,
    };
    const visibleGridRange = SequenceEditorUtil.getVisibleGridRange({
      geometry,
      numCols: 10,
      numRows: 6,
      scrollLeft: 10,
      scrollTop: 10,
      viewportHeight: 20,
      viewportWidth: 32,
    });

    expect(visibleGridRange).toEqual({
      cache: { endCol: 4, endRow: 6, startCol: 0, startRow: 0 },
      visible: { endCol: 3, endRow: 5, startCol: 1, startRow: 1 },
    });
    expect(SequenceEditorUtil.isWithinGridRange({
      cachedGridRange: visibleGridRange.cache,
      visibleGridRange: visibleGridRange.visible,
    })).toBe(true);
    expect(SequenceEditorUtil.isWithinGridRange({
      cachedGridRange: { endCol: 2, endRow: 5, startCol: 0, startRow: 0 },
      visibleGridRange: visibleGridRange.visible,
    })).toBe(false);
  });

  it('scrolls to one-based coordinates and preserves axes that were omitted', () => {
    const scrollTo = vi.fn();
    const scrollContainer = {
      scrollLeft: 12,
      scrollTo,
      scrollTop: 20,
    } satisfies Pick<HTMLDivElement, 'scrollLeft' | 'scrollTo' | 'scrollTop'>;

    SequenceEditorUtil.scrollToPosition({
      geometry: DEFAULT_GRID_GEOMETRY,
      scrollContainer,
      x: 3,
      y: 2,
    });
    expect(scrollTo).toHaveBeenLastCalledWith({
      left: 2 * DEFAULT_GRID_GEOMETRY.cellWidth,
      top: DEFAULT_GRID_GEOMETRY.cellHeight,
    });

    SequenceEditorUtil.scrollToPosition({
      geometry: DEFAULT_GRID_GEOMETRY,
      scrollContainer,
      x: null,
      y: null,
    });
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 12, top: 20 });
    SequenceEditorUtil.scrollToPosition({
      geometry: DEFAULT_GRID_GEOMETRY,
      scrollContainer: null,
      x: 1,
      y: 1,
    });
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });

  it('scrolls to a highlighted search result and ignores missing results', () => {
    const scrollTo = vi.fn();
    const scrollContainer = {
      scrollLeft: 0,
      scrollTo,
      scrollTop: 0,
    } satisfies Pick<HTMLDivElement, 'scrollLeft' | 'scrollTo' | 'scrollTop'>;
    const searchResult = {
      num_matches: 1,
      positions: [{ col: 4, matrix_type: MATRIX_TYPE.NUCLEOTIDE, row: 2 }],
      query: 'A',
      truncated: false,
    };

    SequenceEditorUtil.scrollToSearchResult({
      geometry: DEFAULT_GRID_GEOMETRY,
      scrollContainer,
      searchResult,
      searchResultHighlightedIndex: 0,
    });
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
      left: 4 * DEFAULT_GRID_GEOMETRY.cellWidth,
      top: 2 * DEFAULT_GRID_GEOMETRY.cellHeight,
    });

    SequenceEditorUtil.scrollToSearchResult({
      geometry: DEFAULT_GRID_GEOMETRY,
      scrollContainer,
      searchResult: null,
      searchResultHighlightedIndex: null,
    });
  });
});
