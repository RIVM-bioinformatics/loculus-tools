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
  READING_MODE,
} from '../../models/editor.models';
import type { EditorSelection } from '../../models/editor.models';
import { NucleotideSymbol } from '../../models/palette.models';
import {
  ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE,
  ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
  DEFAULT_GRID_GEOMETRY,
} from '../../constants';

import { SequenceEditorUtil } from './SequenceEditorUtil';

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

describe('SequenceEditorUtil.getDisplayAlignmentWidth', () => {
  it('uses amino-acid columns for condensed translations', () => {
    expect(SequenceEditorUtil.getDisplayAlignmentWidth(10, READING_MODE.AMINO_ACIDS_CONDENSED)).toBe(4);
  });

  it('preserves nucleotide columns in other reading modes', () => {
    expect(SequenceEditorUtil.getDisplayAlignmentWidth(10, READING_MODE.NUCLEOTIDE)).toBe(10);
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

describe('SequenceEditorUtil.drawCanvas amino-acid padding', () => {
  it('renders every padded amino-acid cell with the blank-cell background', () => {
    class MockPath2D {
      public closePath = vi.fn();
      public rect = vi.fn();
    }

    vi.stubGlobal('Path2D', MockPath2D);
    let fillStyle = '';
    const cellBackgrounds: string[] = [];
    const context = {
      arc: vi.fn(),
      beginPath: vi.fn(),
      clearRect: vi.fn(),
      clip: vi.fn(),
      fill: vi.fn(),
      fillRect: vi.fn((x: number, y: number) => {
        if (y === DEFAULT_GRID_GEOMETRY.rulerHeight && x >= 304) {
          cellBackgrounds.push(fillStyle);
        }
      }),
      get fillStyle() {
        return fillStyle;
      },
      set fillStyle(value: string) {
        fillStyle = value;
      },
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

    SequenceEditorUtil.drawCanvas({
      aminoAcidPalette: ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE,
      canvasElement,
      devicePixelRatio: 1,
      geometry: DEFAULT_GRID_GEOMETRY,
      meta: {
        alignmentWidth: 5,
        redoDepth: 0,
        revision: 0,
        sequenceCount: 1,
        undoDepth: 0,
      },
      nucleotidePalette: ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
      readingMode: READING_MODE.AMINO_ACIDS,
      rowNames: ['sequence'],
      rowNamesStartRow: 0,
      scrollLeft: 0,
      scrollTop: 0,
      searchResult: null,
      searchResultHighlightedIndex: null,
      selection: null,
      viewport: {
        aminoAcidCodonOverlay: new Uint8Array([...'MMM  '].map((character) => character.charCodeAt(0))),
        bytes: new Uint8Array([...'ATG  '].map((character) => character.charCodeAt(0))),
        cols: 5,
        rows: 1,
        startCol: 0,
        startRow: 0,
      },
      viewportHeight: 100,
      viewportWidth: 400,
    });

    expect(cellBackgrounds).toEqual([
      '#0F549B',
      '#0F549B',
      '#0F549B',
      '#f7f8f9',
      '#f7f8f9',
    ]);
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
