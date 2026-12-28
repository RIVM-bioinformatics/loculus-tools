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

const createDrawCanvasFixture = (
  overrides: Partial<Parameters<typeof SequenceEditorUtil.drawCanvas>[0]> = {},
) => {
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
    fillStyle: '',
    fillText: vi.fn(),
    isPointInPath: vi.fn((_path: Path2D) => false),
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
    getBoundingClientRect: () => ({
      bottom: 100,
      height: 100,
      left: 0,
      right: 400,
      top: 0,
      width: 400,
      x: 0,
      y: 0,
    }),
    getContext: () => context,
    height: 100,
    width: 400,
  } as unknown as HTMLCanvasElement;
  const params: Parameters<typeof SequenceEditorUtil.drawCanvas>[0] = {
    aminoAcidPalette: ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE,
    canvasElement,
    devicePixelRatio: 1,
    geometry: DEFAULT_GRID_GEOMETRY,
    meta: {
      alignmentWidth: 4,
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
      bytes: Uint8Array.from('ACGT', (character) => character.codePointAt(0) ?? 0),
      cols: 4,
      rows: 1,
      startCol: 0,
      startRow: 0,
    },
    viewportHeight: 100,
    viewportWidth: 400,
    ...overrides,
  };

  return { canvasElement, context, params };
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

describe('SequenceEditorUtil.getDisplayAlignmentWidth', () => {
  it('uses amino-acid columns for condensed translations', () => {
    expect(SequenceEditorUtil.getDisplayAlignmentWidth(10, READING_MODE.AMINO_ACIDS_CONDENSED)).toBe(4);
  });

  it('preserves nucleotide columns in other reading modes', () => {
    expect(SequenceEditorUtil.getDisplayAlignmentWidth(10, READING_MODE.NUCLEOTIDE)).toBe(10);
  });
});

describe('SequenceEditorUtil.getScrollLeftForReadingModeChange', () => {
  it.each([
    [READING_MODE.AMINO_ACIDS_CONDENSED, READING_MODE.AMINO_ACIDS_CONDENSED, 90],
    [READING_MODE.NUCLEOTIDE, READING_MODE.AMINO_ACIDS, 90],
    [READING_MODE.NUCLEOTIDE, READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS, 90],
    [READING_MODE.AMINO_ACIDS, READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS, 90],
    [READING_MODE.NUCLEOTIDE, READING_MODE.AMINO_ACIDS_CONDENSED, 30],
    [READING_MODE.AMINO_ACIDS, READING_MODE.AMINO_ACIDS_CONDENSED, 30],
    [READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS, READING_MODE.AMINO_ACIDS_CONDENSED, 30],
    [READING_MODE.AMINO_ACIDS_CONDENSED, READING_MODE.NUCLEOTIDE, 270],
    [READING_MODE.AMINO_ACIDS_CONDENSED, READING_MODE.AMINO_ACIDS, 270],
    [READING_MODE.AMINO_ACIDS_CONDENSED, READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS, 270],
  ])('scales scrollLeft from %s to %s', (prevReadingMode, readingMode, expectedScrollLeft) => {
    expect(SequenceEditorUtil.getScrollLeftForReadingModeChange(90, readingMode, prevReadingMode)).toBe(expectedScrollLeft);
  });
});

describe('SequenceEditorUtil.shouldClearSelectionOnReadingViewChange', () => {
  it.each([
    {
      expected: true,
      label: 'cell',
      selection: { cells: { endCol: 2, endRow: 1, startCol: 1, startRow: 0 } },
    },
    {
      expected: true,
      label: 'column',
      selection: { cols: [1, 2] },
    },
    {
      expected: false,
      label: 'row',
      selection: { rows: [1, 2] },
    },
    {
      expected: false,
      label: 'empty column',
      selection: { cols: [] },
    },
    {
      expected: false,
      label: 'no selection',
      selection: null,
    },
  ] satisfies Array<{
    expected: boolean;
    label: string;
    selection: EditorSelection | null;
  }>)('returns $expected for a $label selection', ({ expected, selection }) => {
    expect(SequenceEditorUtil.shouldClearSelectionOnReadingViewChange(selection)).toBe(expected);
  });
});

describe('SequenceEditorUtil.shouldClearSearchOnReadingModeChange', () => {
  it.each([
    [READING_MODE.NUCLEOTIDE, READING_MODE.NUCLEOTIDE, false],
    [READING_MODE.NUCLEOTIDE, READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS, false],
    [READING_MODE.NUCLEOTIDE, READING_MODE.AMINO_ACIDS, true],
    [READING_MODE.NUCLEOTIDE, READING_MODE.AMINO_ACIDS_CONDENSED, true],
    [READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS, READING_MODE.NUCLEOTIDE, false],
    [READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS, READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS, false],
    [READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS, READING_MODE.AMINO_ACIDS, true],
    [READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS, READING_MODE.AMINO_ACIDS_CONDENSED, true],
    [READING_MODE.AMINO_ACIDS, READING_MODE.NUCLEOTIDE, true],
    [READING_MODE.AMINO_ACIDS, READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS, true],
    [READING_MODE.AMINO_ACIDS, READING_MODE.AMINO_ACIDS, false],
    [READING_MODE.AMINO_ACIDS, READING_MODE.AMINO_ACIDS_CONDENSED, false],
    [READING_MODE.AMINO_ACIDS_CONDENSED, READING_MODE.NUCLEOTIDE, true],
    [READING_MODE.AMINO_ACIDS_CONDENSED, READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS, true],
    [READING_MODE.AMINO_ACIDS_CONDENSED, READING_MODE.AMINO_ACIDS, false],
    [READING_MODE.AMINO_ACIDS_CONDENSED, READING_MODE.AMINO_ACIDS_CONDENSED, false],
  ])('returns %s for target mode %s and previous mode %s', (readingMode, prevReadingMode, expected) => {
    expect(SequenceEditorUtil.shouldClearSearchOnReadingModeChange(readingMode, prevReadingMode)).toBe(expected);
  });
});

describe('SequenceEditorUtil.shouldReapplySearchOnReadingFrameChange', () => {
  it.each([
    [1, 1, false],
    [2, 1, true],
  ])('returns %s for target frame %s and previous frame %s', (readingFrame, prevReadingFrame, expected) => {
    expect(SequenceEditorUtil.shouldReapplySearchOnReadingFrameChange(readingFrame, prevReadingFrame)).toBe(expected);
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

  it('fills columns beyond a sequence end with empty characters', () => {
    vi.spyOn(StringUtil, 'createUuid').mockReturnValue('selected-uuid');

    expect(SequenceEditorUtil.getSelectedFasta('>first\nACGT', { cols: [3, 5] }))
      .toBe('>selected-uuid\nT\n');
  });

  it('returns no copied sequence when the selection has no valid columns or rows', () => {
    expect(SequenceEditorUtil.getSelectedFasta('>first\nACGT', { cols: [] })).toBe('');
    expect(SequenceEditorUtil.getSelectedFasta('>first\nACGT', { rows: [-1, 2] })).toBe('');
    expect(SequenceEditorUtil.getSelectedFasta('>first\nACGT', {})).toBe('');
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

describe('SequenceEditorUtil.drawCanvas guards and path lookup', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns an empty assembly when the canvas or its 2D context is unavailable', () => {
    const fixture = createDrawCanvasFixture();
    const noCanvas = SequenceEditorUtil.drawCanvas({
      ...fixture.params,
      canvasElement: null as unknown as HTMLCanvasElement,
    });
    const noContext = SequenceEditorUtil.drawCanvas({
      ...fixture.params,
      canvasElement: { getContext: () => null } as unknown as HTMLCanvasElement,
    });

    expect(noCanvas.cells.pathPropertiesMap.size).toBe(0);
    expect(noContext.cells.pathPropertiesMap.size).toBe(0);
  });

  it('throws if the canvas loses its context while drawing', () => {
    const fixture = createDrawCanvasFixture();
    let contextCalls = 0;
    const canvasElement = {
      ...fixture.canvasElement,
      getContext: () => {
        contextCalls++;
        return contextCalls === 1 ? fixture.context : null;
      },
    } as unknown as HTMLCanvasElement;

    expect(() => SequenceEditorUtil.drawCanvas({
      ...fixture.params,
      canvasElement,
    })).toThrow('Failed to acquire 2D canvas context.');
  });

  it('hit-tests ruler, label, divider, and cell paths in priority order', () => {
    const fixture = createDrawCanvasFixture();
    const editorAssembly = SequenceEditorUtil.drawCanvas(fixture.params);
    const targets = [
      editorAssembly.ruler.pathPropertiesMap.entries().next().value,
      editorAssembly.labels.pathPropertiesMap.entries().next().value,
      editorAssembly.divider.pathPropertiesMap.entries().next().value,
      editorAssembly.cells.pathPropertiesMap.entries().next().value,
    ];

    for (const target of targets) {
      if (!target) {
        throw new Error('Expected the canvas assembly to contain every path type.');
      }
      const [path, properties] = target;
      fixture.context.isPointInPath.mockImplementation((candidatePath) => candidatePath === path);
      expect(SequenceEditorUtil.getPathPropertiesFromCanvas({
        canvas: fixture.canvasElement,
        devicePixelRatio: 1,
        editorAssembly,
        event: { clientX: 10, clientY: 20 } as MouseEvent,
      })).toEqual(properties);
    }

    fixture.context.isPointInPath.mockImplementation(() => false);
    expect(SequenceEditorUtil.getPathPropertiesFromCanvas({
      canvas: fixture.canvasElement,
      devicePixelRatio: 1,
      editorAssembly,
      event: { clientX: 10, clientY: 20 } as MouseEvent,
    })).toBeUndefined();
    expect(SequenceEditorUtil.getShiftClickSelection({
      currentSelection: null,
      endPath: { col: 2, type: EDITOR_PATH_PROPERTIES_TYPE.RULER },
      startPath: { col: 1, type: EDITOR_PATH_PROPERTIES_TYPE.RULER },
    })).toBeUndefined();
    expect(SequenceEditorUtil.getShiftClickSelection({
      currentSelection: { cols: [1] },
      endPath: { row: 1, type: EDITOR_PATH_PROPERTIES_TYPE.LABEL },
      startPath: null,
    })).toBeUndefined();
  });
});

describe('SequenceEditorUtil.drawCanvas search and selection combinations', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders selected amino-acid cells and combines row-name and codon search matches', () => {
    const fixture = createDrawCanvasFixture({
      meta: {
        alignmentWidth: 4,
        redoDepth: 0,
        revision: 0,
        sequenceCount: 2,
        undoDepth: 0,
      },
      readingFrame: 2,
      readingMode: READING_MODE.AMINO_ACIDS,
      rowNames: [],
      searchResult: {
        num_matches: 4,
        positions: [
          { col: 0, matrix_type: MATRIX_TYPE.RECORD_NAME, row: 0 },
          { col: 0, matrix_type: MATRIX_TYPE.AMINO_ACID, row: 1 },
          { col: 1, matrix_type: MATRIX_TYPE.AMINO_ACID, row: 1 },
          { col: 6, matrix_type: MATRIX_TYPE.NUCLEOTIDE, row: 1 },
          { col: 0, matrix_type: MATRIX_TYPE.NUCLEOTIDE, row: 3 },
        ],
        query: 'A',
        truncated: false,
      },
      searchResultHighlightedIndex: 2,
      selection: {
        cells: { endCol: 2, endRow: 1, startCol: 1, startRow: 1 },
      },
      viewport: {
        aminoAcidCodonOverlay: Uint8Array.from('MMM MMM', (character) => character.codePointAt(0) ?? 0),
        bytes: Uint8Array.from('ACGTACGT', (character) => character.codePointAt(0) ?? 0),
        cols: 4,
        rows: 2,
        startCol: 0,
        startRow: 0,
      },
    });

    const editorAssembly = SequenceEditorUtil.drawCanvas(fixture.params);

    expect(editorAssembly.cells.pathPropertiesMap.size).toBe(8);
    expect(fixture.context.fillText).toHaveBeenCalledWith(expect.stringContaining(':'), 8, 37);
  });

  it('fills an active amino-acid search result across its complete codon', () => {
    const fixture = createDrawCanvasFixture({
      meta: {
        alignmentWidth: 3,
        redoDepth: 0,
        revision: 0,
        sequenceCount: 1,
        undoDepth: 0,
      },
      readingFrame: 1,
      readingMode: READING_MODE.AMINO_ACIDS,
      searchResult: {
        num_matches: 1,
        positions: [{ col: 0, matrix_type: MATRIX_TYPE.AMINO_ACID, row: 0 }],
        query: 'M',
        truncated: false,
      },
      searchResultHighlightedIndex: 0,
      viewport: {
        aminoAcidCodonOverlay: Uint8Array.from('MMM', (character) => character.codePointAt(0) ?? 0),
        bytes: Uint8Array.from('ATG', (character) => character.codePointAt(0) ?? 0),
        cols: 3,
        rows: 1,
        startCol: 0,
        startRow: 0,
      },
    });

    SequenceEditorUtil.drawCanvas(fixture.params);

    expect(fixture.context.fillRect).toHaveBeenCalledWith(306, 28, 16, 18);
    expect(fixture.context.fillRect).toHaveBeenCalledWith(322, 28, 18, 18);
    expect(fixture.context.fillRect).toHaveBeenCalledWith(340, 28, 16, 18);
  });

  it('draws selected rows without allocating a highlighted-search overlay', () => {
    const fixture = createDrawCanvasFixture({
      searchResult: {
        num_matches: 1,
        positions: [{ col: 0, matrix_type: MATRIX_TYPE.NUCLEOTIDE, row: 0 }],
        query: 'A',
        truncated: false,
      },
      selection: { rows: [0] },
      viewport: {
        bytes: Uint8Array.from('ACGT', (character) => character.codePointAt(0) ?? 0),
        cols: 4,
        rows: 1,
        startCol: 0,
        startRow: 0,
      },
    });

    expect(SequenceEditorUtil.drawCanvas(fixture.params).cells.pathPropertiesMap.size).toBe(4);
  });

  it('highlights a selected row name when its record-name match is focused', () => {
    const fixture = createDrawCanvasFixture({
      diffHighlightingReferenceRow: 0,
      isDiffHighlightingEnabled: true,
      meta: {
        alignmentWidth: 1,
        redoDepth: 0,
        revision: 0,
        sequenceCount: 1,
        undoDepth: 0,
      },
      rowNames: ['sequence'],
      searchResult: {
        num_matches: 1,
        positions: [{ col: 0, matrix_type: MATRIX_TYPE.RECORD_NAME, row: 0 }],
        query: 'sequence',
        truncated: false,
      },
      searchResultHighlightedIndex: 0,
      selection: { cols: [0] },
      viewport: {
        bytes: Uint8Array.from('A', (character) => character.codePointAt(0) ?? 0),
        cols: 1,
        rows: 1,
        startCol: 0,
        startRow: 0,
      },
    });

    SequenceEditorUtil.drawCanvas(fixture.params);

    expect(fixture.context.fillRect).toHaveBeenCalledWith(
      2,
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
    );
    expect(fixture.context.arc).toHaveBeenCalledWith(12, expect.any(Number), 2.5, 0, Math.PI * 2);
  });

  it('uses the blank-cell background for blank nucleotide cells', () => {
    const fixture = createDrawCanvasFixture({
      meta: {
        alignmentWidth: 1,
        redoDepth: 0,
        revision: 0,
        sequenceCount: 1,
        undoDepth: 0,
      },
      viewport: {
        bytes: Uint8Array.of(' '.codePointAt(0) ?? 32),
        cols: 1,
        rows: 1,
        startCol: 0,
        startRow: 0,
      },
    });
    const fillStylesAtFillRect: string[] = [];
    fixture.context.fillRect.mockImplementation(() => {
      fillStylesAtFillRect.push(fixture.context.fillStyle);
    });

    SequenceEditorUtil.drawCanvas(fixture.params);

    expect(fillStylesAtFillRect).toContain('#f7f8f9');
  });

  it('skips rows and columns that are completely outside the viewport', () => {
    for (const scrollTop of [1000, -1000]) {
      const fixture = createDrawCanvasFixture({
        scrollTop,
        viewportHeight: 100,
      });
      expect(SequenceEditorUtil.drawCanvas(fixture.params).cells.pathPropertiesMap.size).toBe(0);
    }

    for (const scrollLeft of [1000, -1000]) {
      const fixture = createDrawCanvasFixture({
        scrollLeft,
        viewportWidth: 200,
      });
      expect(SequenceEditorUtil.drawCanvas(fixture.params).cells.pathPropertiesMap.size).toBe(0);
    }
  });

  it('omits ruler labels clipped on either side of the visible canvas', () => {
    for (const scrollLeft of [0, 1000]) {
      const fixture = createDrawCanvasFixture({
        meta: {
          alignmentWidth: 12,
          redoDepth: 0,
          revision: 0,
          sequenceCount: 1,
          undoDepth: 0,
        },
        scrollLeft,
        viewport: {
          bytes: Uint8Array.from('ACGTACGTACGT', (character) => character.codePointAt(0) ?? 0),
          cols: 12,
          rows: 1,
          startCol: 0,
          startRow: 0,
        },
        viewportWidth: 200,
      });
      SequenceEditorUtil.drawCanvas(fixture.params);
      expect(fixture.context.fillText).not.toHaveBeenCalledWith('10', expect.any(Number), expect.any(Number));
    }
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
    const aminoAcidCodonOverlay = Uint8Array.from('MMMKKKMMMPPP', (character) => character.codePointAt(0) ?? 0);
    const referenceResult = {
      aminoAcidCodonOverlay,
      bytes: Uint8Array.from('ATGAAA', (character) => character.codePointAt(0) ?? 0),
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
        bytes: Uint8Array.from('ATGAAAATGCCC', (character) => character.codePointAt(0) ?? 0),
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

  it('renders gap markers when the reference or viewport bytes are missing', () => {
    const nucleotideFixture = createDrawCanvasFixture({
      diffHighlightingReferenceRow: 0,
      diffHighlightingReferenceRowResult: {
        bytes: Uint8Array.from(' ', (character) => character.codePointAt(0) ?? 0),
        cols: 1,
        rows: 1,
        startCol: 0,
        startRow: 0,
      },
      isDiffHighlightingEnabled: true,
      meta: {
        alignmentWidth: 2,
        redoDepth: 0,
        revision: 0,
        sequenceCount: 2,
        undoDepth: 0,
      },
      viewport: {
        bytes: Uint8Array.from('A C', (character) => character.codePointAt(0) ?? 0),
        cols: 2,
        rows: 2,
        startCol: 0,
        startRow: 0,
      },
    });
    SequenceEditorUtil.drawCanvas(nucleotideFixture.params);

    const aminoAcidFixture = createDrawCanvasFixture({
      diffHighlightingReferenceRow: 0,
      diffHighlightingReferenceRowResult: {
        bytes: Uint8Array.from('A', (character) => character.codePointAt(0) ?? 0),
        cols: 1,
        rows: 1,
        startCol: 0,
        startRow: 0,
      },
      isDiffHighlightingEnabled: true,
      meta: {
        alignmentWidth: 2,
        redoDepth: 0,
        revision: 0,
        sequenceCount: 2,
        undoDepth: 0,
      },
      readingMode: READING_MODE.AMINO_ACIDS,
      viewport: {
        aminoAcidCodonOverlay: Uint8Array.from('MMMM', (character) => character.codePointAt(0) ?? 0),
        bytes: Uint8Array.from('ACGT', (character) => character.codePointAt(0) ?? 0),
        cols: 2,
        rows: 2,
        startCol: 0,
        startRow: 0,
      },
    });
    SequenceEditorUtil.drawCanvas(aminoAcidFixture.params);

    expect(nucleotideFixture.context.fillText).toHaveBeenCalledWith('-', expect.any(Number), expect.any(Number));
    expect(aminoAcidFixture.context.fillText).toHaveBeenCalledWith('-', expect.any(Number), expect.any(Number));
  });

  it('uses the amino-acid palette for nucleotide-plus-amino-acid cells', () => {
    const fixture = createDrawCanvasFixture({
      meta: {
        alignmentWidth: 1,
        redoDepth: 0,
        revision: 0,
        sequenceCount: 1,
        undoDepth: 0,
      },
      readingMode: READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS,
      viewport: {
        aminoAcidCodonOverlay: Uint8Array.from('M', (character) => character.codePointAt(0) ?? 0),
        bytes: Uint8Array.from('A', (character) => character.codePointAt(0) ?? 0),
        cols: 1,
        rows: 1,
        startCol: 0,
        startRow: 0,
      },
    });
    const fillStylesAtFillRect: string[] = [];
    fixture.context.fillRect.mockImplementation(() => {
      fillStylesAtFillRect.push(fixture.context.fillStyle);
    });

    SequenceEditorUtil.drawCanvas(fixture.params);

    expect(fillStylesAtFillRect).toContain(
      ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE.paletteColors[AminoAcidSymbol.M].background,
    );
  });

  it('stops amino-acid search outlines when the overlay byte is unavailable', () => {
    const fixture = createDrawCanvasFixture({
      meta: {
        alignmentWidth: 3,
        redoDepth: 0,
        revision: 0,
        sequenceCount: 1,
        undoDepth: 0,
      },
      readingFrame: 1,
      readingMode: READING_MODE.AMINO_ACIDS,
      searchResult: {
        num_matches: 1,
        positions: [{ col: 0, matrix_type: MATRIX_TYPE.AMINO_ACID, row: 0 }],
        query: 'M',
        truncated: false,
      },
      viewport: {
        bytes: Uint8Array.from('ATG', (character) => character.codePointAt(0) ?? 0),
        cols: 3,
        rows: 1,
        startCol: 0,
        startRow: 0,
      },
    });

    expect(() => SequenceEditorUtil.drawCanvas(fixture.params)).not.toThrow();
    expect(fixture.context.stroke).toHaveBeenCalled();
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

  it('clears selections that are missing rows or contain no valid rows', () => {
    expect(SequenceEditorUtil.getPostDeleteRowsSelection(null, 2)).toBeNull();
    expect(SequenceEditorUtil.getPostDeleteRowsSelection({ rows: [-1, 2, 3] }, 2)).toBeNull();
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

  it('keeps the reference row unchanged for invalid moves', () => {
    expect(SequenceEditorUtil.getMovedReferenceRowIndex(-1, [1], EDITOR_DIRECTION.UP, 6, false)).toBe(-1);
    expect(SequenceEditorUtil.getMovedReferenceRowIndex(2, [], EDITOR_DIRECTION.UP, 6, false)).toBe(2);
    expect(SequenceEditorUtil.getMovedReferenceRowIndex(2, [99], EDITOR_DIRECTION.UP, 6, false)).toBe(2);
    expect(SequenceEditorUtil.getMovedReferenceRowIndex(2, [1], EDITOR_DIRECTION.LEFT, 6, false)).toBe(2);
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

describe('SequenceEditorUtil.getStatusBarSelectionStats', () => {
  it('reports the selected columns and row totals for each selection shape', () => {
    expect(SequenceEditorUtil.getStatusBarSelectionStats(null)).toEqual({
      cols: 0,
      pos: 0,
      selectedSeqs: 0,
      totalSelectedChars: 0,
    });
    expect(SequenceEditorUtil.getStatusBarSelectionStats({
      cells: { endCol: 5, endRow: 3, startCol: 2, startRow: 1 },
    })).toEqual({
      cols: 4,
      pos: 3,
      selectedSeqs: 3,
      totalSelectedChars: 12,
    });
    expect(SequenceEditorUtil.getStatusBarSelectionStats({ cols: [2, 3] }, engineMeta)).toEqual({
      cols: 2,
      pos: 3,
      selectedSeqs: 6,
      totalSelectedChars: 12,
    });
    expect(SequenceEditorUtil.getStatusBarSelectionStats({ cols: [] })).toEqual({
      cols: 0,
      pos: 0,
      selectedSeqs: 0,
      totalSelectedChars: 0,
    });
    expect(SequenceEditorUtil.getStatusBarSelectionStats({ cols: [3] }, null)).toEqual({
      cols: 1,
      pos: 4,
      selectedSeqs: 0,
      totalSelectedChars: 0,
    });
    expect(SequenceEditorUtil.getStatusBarSelectionStats({ rows: [2] }, engineMeta)).toEqual({
      cols: 8,
      pos: 0,
      selectedSeqs: 1,
      totalSelectedChars: 8,
    });
    expect(SequenceEditorUtil.getStatusBarSelectionStats({ rows: [2] })).toEqual({
      cols: 0,
      pos: 0,
      selectedSeqs: 1,
      totalSelectedChars: 0,
    });
    expect(SequenceEditorUtil.getStatusBarSelectionStats({})).toEqual({
      cols: 0,
      pos: 0,
      selectedSeqs: 0,
      totalSelectedChars: 0,
    });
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
    expect(SequenceEditorUtil.getShiftClickSelection({
      currentSelection: { cols: [3] },
      endPath: { col: 1, row: 0, type: EDITOR_PATH_PROPERTIES_TYPE.CELL },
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
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [0] },
      { cols: [0] },
      EDITOR_DIRECTION.LEFT,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [7] },
      { cols: [7] },
      EDITOR_DIRECTION.RIGHT,
      engineMeta,
    )).toBeNull();
  });

  it('expands amino-acid cell and column selections by whole codons', () => {
    const aminoAcidMeta = { ...engineMeta, alignmentWidth: 9 };

    expect(SequenceEditorUtil.getExpandedSelection(
      { cells: { endCol: 5, endRow: 1, startCol: 3, startRow: 1 } },
      { cells: { endCol: 5, endRow: 1, startCol: 3, startRow: 1 } },
      EDITOR_DIRECTION.LEFT,
      aminoAcidMeta,
      READING_MODE.AMINO_ACIDS,
    )).toEqual({ cells: { endCol: 5, endRow: 1, startCol: 0, startRow: 1 } });
    expect(SequenceEditorUtil.getExpandedSelection(
      { cells: { endCol: 2, endRow: 1, startCol: 0, startRow: 1 } },
      { cells: { endCol: 2, endRow: 1, startCol: 0, startRow: 1 } },
      EDITOR_DIRECTION.RIGHT,
      aminoAcidMeta,
      READING_MODE.AMINO_ACIDS,
    )).toEqual({ cells: { endCol: 5, endRow: 1, startCol: 0, startRow: 1 } });
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [3, 4, 5] },
      { cols: [3, 4, 5] },
      EDITOR_DIRECTION.LEFT,
      aminoAcidMeta,
      READING_MODE.AMINO_ACIDS,
    )).toEqual({ cols: [0, 1, 2, 3, 4, 5] });
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [0, 1, 2] },
      { cols: [0, 1, 2] },
      EDITOR_DIRECTION.RIGHT,
      aminoAcidMeta,
      READING_MODE.AMINO_ACIDS,
    )).toEqual({ cols: [0, 1, 2, 3, 4, 5] });
  });

  it('contracts expanded amino-acid selections in codon-sized steps and respects boundaries', () => {
    const aminoAcidMeta = { ...engineMeta, alignmentWidth: 9 };

    expect(SequenceEditorUtil.getExpandedSelection(
      { cells: { endCol: 8, endRow: 1, startCol: 3, startRow: 1 } },
      { cells: { endCol: 5, endRow: 1, startCol: 3, startRow: 1 } },
      EDITOR_DIRECTION.LEFT,
      aminoAcidMeta,
      READING_MODE.AMINO_ACIDS,
    )).toEqual({ cells: { endCol: 5, endRow: 1, startCol: 3, startRow: 1 } });
    expect(SequenceEditorUtil.getExpandedSelection(
      { cells: { endCol: 5, endRow: 1, startCol: 0, startRow: 1 } },
      { cells: { endCol: 5, endRow: 1, startCol: 3, startRow: 1 } },
      EDITOR_DIRECTION.RIGHT,
      aminoAcidMeta,
      READING_MODE.AMINO_ACIDS,
    )).toEqual({ cells: { endCol: 5, endRow: 1, startCol: 3, startRow: 1 } });
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [3, 4, 5, 6, 7, 8] },
      { cols: [3, 4, 5] },
      EDITOR_DIRECTION.LEFT,
      aminoAcidMeta,
      READING_MODE.AMINO_ACIDS,
    )).toEqual({ cols: [3, 4, 5] });
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [0, 1, 2, 3, 4, 5] },
      { cols: [3, 4, 5] },
      EDITOR_DIRECTION.RIGHT,
      aminoAcidMeta,
      READING_MODE.AMINO_ACIDS,
    )).toEqual({ cols: [3, 4, 5] });
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [0, 1, 2, 3, 4, 5] },
      { cols: [3, 4, 5] },
      EDITOR_DIRECTION.LEFT,
      aminoAcidMeta,
      READING_MODE.AMINO_ACIDS,
    )).toBeNull();
  });

  it('handles amino-acid column expansion and contraction at frame-aligned boundaries', () => {
    const wideMeta = { ...engineMeta, alignmentWidth: 12 };
    const narrowMeta = { ...engineMeta, alignmentWidth: 9 };

    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [3, 4, 5, 6, 7, 8] },
      { cols: [6, 7, 8] },
      EDITOR_DIRECTION.LEFT,
      wideMeta,
      READING_MODE.AMINO_ACIDS,
    )).toEqual({ cols: [0, 1, 2, 3, 4, 5, 6, 7, 8] });
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [3, 4, 5, 6, 7, 8] },
      { cols: [3, 4, 5] },
      EDITOR_DIRECTION.LEFT,
      wideMeta,
      READING_MODE.AMINO_ACIDS,
    )).toEqual({ cols: [3, 4, 5] });
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [3, 4, 5] },
      { cols: [0, 1, 2] },
      EDITOR_DIRECTION.LEFT,
      wideMeta,
      READING_MODE.AMINO_ACIDS,
    )).toBeNull();
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [3, 4, 5, 6, 7, 8] },
      { cols: [3, 4, 5] },
      EDITOR_DIRECTION.RIGHT,
      wideMeta,
      READING_MODE.AMINO_ACIDS,
    )).toEqual({ cols: [3, 4, 5, 6, 7, 8, 9, 10, 11] });
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [3, 4, 5, 6, 7, 8] },
      { cols: [3, 4, 5] },
      EDITOR_DIRECTION.RIGHT,
      narrowMeta,
      READING_MODE.AMINO_ACIDS,
    )).toBeNull();
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [6, 7, 8] },
      { cols: [6, 7, 8] },
      EDITOR_DIRECTION.RIGHT,
      narrowMeta,
      READING_MODE.AMINO_ACIDS,
    )).toBeNull();
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [0, 1, 2] },
      { cols: [0, 1, 2] },
      EDITOR_DIRECTION.LEFT,
      wideMeta,
      READING_MODE.AMINO_ACIDS,
    )).toBeNull();
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [0, 1, 2] },
      { cols: [3, 4, 5] },
      EDITOR_DIRECTION.RIGHT,
      wideMeta,
      READING_MODE.AMINO_ACIDS,
    )).toBeNull();
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [] },
      { cols: [1] },
      EDITOR_DIRECTION.LEFT,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [1] },
      { cols: [] },
      EDITOR_DIRECTION.LEFT,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getExpandedSelection(
      { cols: [1] },
      { cols: [1] },
      EDITOR_DIRECTION.UP,
      engineMeta,
    )).toBeNull();
  });

  it('contracts vertical cell ranges and returns null for missing vertical anchors', () => {
    expect(SequenceEditorUtil.getExpandedSelection(
      { cells: { endCol: 2, endRow: 4, startCol: 2, startRow: 2 } },
      { cells: { endCol: 2, endRow: 3, startCol: 2, startRow: 2 } },
      EDITOR_DIRECTION.UP,
      engineMeta,
    )).toEqual({ cells: { endCol: 2, endRow: 3, startCol: 2, startRow: 2 } });
    expect(SequenceEditorUtil.getExpandedSelection(
      { cells: { endCol: 2, endRow: 3, startCol: 2, startRow: 1 } },
      { cells: { endCol: 2, endRow: 3, startCol: 2, startRow: 2 } },
      EDITOR_DIRECTION.DOWN,
      engineMeta,
    )).toEqual({ cells: { endCol: 2, endRow: 3, startCol: 2, startRow: 2 } });
    expect(SequenceEditorUtil.getExpandedSelection(
      { cells: { endCol: 2, endRow: 2, startCol: 2, startRow: 1 } },
      { rows: [1] },
      EDITOR_DIRECTION.UP,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getExpandedSelection(
      { cells: { endCol: 2, endRow: 2, startCol: 2, startRow: 1 } },
      { rows: [1] },
      EDITOR_DIRECTION.DOWN,
      engineMeta,
    )).toBeNull();
  });

  it('returns null for incomplete anchors and keeps row selections unchanged', () => {
    expect(SequenceEditorUtil.getExpandedSelection(
      { cells: { endCol: 1, endRow: 1, startCol: 1, startRow: 1 } },
      { rows: [1] },
      EDITOR_DIRECTION.LEFT,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getExpandedSelection(
      { rows: [2, 3] },
      { rows: [2] },
      EDITOR_DIRECTION.LEFT,
      engineMeta,
    )).toEqual({ rows: [2, 3] });
    expect(SequenceEditorUtil.getExpandedSelection(
      {},
      {},
      EDITOR_DIRECTION.LEFT,
      engineMeta,
    )).toBeNull();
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

  it('keeps relative row selections stable at boundaries and rejects unrelated directions', () => {
    expect(SequenceEditorUtil.getMovedRowsRelativeSelection(
      { cells: { endCol: 2, endRow: 5, startCol: 1, startRow: 4 } },
      EDITOR_DIRECTION.DOWN,
      engineMeta,
    )).toBeDefined();
    expect(SequenceEditorUtil.getMovedRowsRelativeSelection(
      { cells: { endCol: 2, endRow: 5, startCol: 1, startRow: 4 } },
      EDITOR_DIRECTION.RIGHT,
      engineMeta,
    )).toEqual({ cells: { endCol: 2, endRow: 5, startCol: 1, startRow: 4 } });
    expect(SequenceEditorUtil.getMovedRowsRelativeSelection(
      { rows: [] },
      EDITOR_DIRECTION.UP,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getMovedRowsRelativeSelection(
      { rows: [1] },
      EDITOR_DIRECTION.LEFT,
      engineMeta,
    )).toBeNull();
  });

  it('moves selected rows relatively and leaves boundary selections unchanged', () => {
    expect(SequenceEditorUtil.getMovedRowsRelativeSelection(
      { cells: { endCol: 3, endRow: 3, startCol: 1, startRow: 2 } },
      EDITOR_DIRECTION.UP,
      engineMeta,
    )).toEqual({ cells: { endCol: 3, endRow: 2, startCol: 1, startRow: 1 } });
    expect(SequenceEditorUtil.getMovedRowsRelativeSelection(
      { cells: { endCol: 3, endRow: 3, startCol: 1, startRow: 2 } },
      EDITOR_DIRECTION.DOWN,
      engineMeta,
    )).toEqual({ cells: { endCol: 3, endRow: 4, startCol: 1, startRow: 3 } });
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

  it('moves cell selections vertically and rejects invalid column moves', () => {
    expect(SequenceEditorUtil.getMovedSelection(
      { cells: { endCol: 2, endRow: 2, startCol: 1, startRow: 1 } },
      EDITOR_DIRECTION.UP,
      engineMeta,
    )).toEqual({ cells: { endCol: 2, endRow: 1, startCol: 1, startRow: 0 } });
    expect(SequenceEditorUtil.getMovedSelection(
      { cells: { endCol: 2, endRow: 2, startCol: 1, startRow: 1 } },
      EDITOR_DIRECTION.DOWN,
      engineMeta,
    )).toEqual({ cells: { endCol: 2, endRow: 3, startCol: 1, startRow: 2 } });
    expect(SequenceEditorUtil.getMovedSelection(
      { cells: { endCol: 2, endRow: 5, startCol: 1, startRow: 4 } },
      EDITOR_DIRECTION.DOWN,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getMovedSelection(
      { cells: { endCol: 2, endRow: 1, startCol: 1, startRow: 0 } },
      EDITOR_DIRECTION.UP,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getMovedSelection(
      { cols: [2] },
      EDITOR_DIRECTION.UP,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getMovedSelection(
      { cols: [] },
      EDITOR_DIRECTION.RIGHT,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getMovedSelection(
      { rows: [] },
      EDITOR_DIRECTION.DOWN,
      engineMeta,
    )).toBeNull();
    expect(SequenceEditorUtil.getMovedSelection({}, EDITOR_DIRECTION.RIGHT, engineMeta)).toBeNull();
    expect(SequenceEditorUtil.getMovedSelection(
      { cols: [1, 2, 3] },
      EDITOR_DIRECTION.LEFT,
      engineMeta,
      READING_MODE.AMINO_ACIDS,
      2,
    )).toBeNull();
  });

  it('moves amino-acid cells and columns by one complete character in the active frame', () => {
    expect(SequenceEditorUtil.getMovedSelection(
      { cells: { endCol: 3, endRow: 1, startCol: 1, startRow: 1 } },
      EDITOR_DIRECTION.RIGHT,
      engineMeta,
      READING_MODE.AMINO_ACIDS,
      2,
    )).toEqual({ cells: { endCol: 6, endRow: 1, startCol: 4, startRow: 1 } });
    expect(SequenceEditorUtil.getMovedSelection(
      { cols: [1, 2, 3] },
      EDITOR_DIRECTION.RIGHT,
      engineMeta,
      READING_MODE.AMINO_ACIDS,
      2,
    )).toEqual({ cols: [4, 5, 6] });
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
    expect(SequenceEditorUtil.getPostPasteSequencesSelection({}, insertedFasta)).toBeNull();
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
    expect(SequenceEditorUtil.getPostUpsertSelection({}, EDITOR_DIRECTION.RIGHT)).toBeNull();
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
    expect(SequenceEditorUtil.getRowsToMove({ rows: [2, 3] }, EDITOR_DIRECTION.LEFT, engineMeta)).toEqual([2, 3]);
    expect(SequenceEditorUtil.getRowsToMove({ rows: [0, 1, 2, 3, 4, 5] }, EDITOR_DIRECTION.UP, engineMeta)).toBeUndefined();
    expect(SequenceEditorUtil.getRowsToMove({ cols: [0] }, EDITOR_DIRECTION.DOWN, engineMeta)).toBeUndefined();
    expect(SequenceEditorUtil.getRowsToMove({}, EDITOR_DIRECTION.UP, engineMeta)).toBeUndefined();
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

  it('selects complete amino-acid codons in the active reading frame', () => {
    expect(SequenceEditorUtil.getSelectionFromPathProperties({
      alignmentWidth: engineMeta.alignmentWidth,
      endPath: { col: 2, row: 1, type: EDITOR_PATH_PROPERTIES_TYPE.CELL },
      readingFrame: 2,
      readingMode: READING_MODE.AMINO_ACIDS,
      startPath: { col: 2, row: 1, type: EDITOR_PATH_PROPERTIES_TYPE.CELL },
    })).toEqual({ cells: { endCol: 3, endRow: 1, startCol: 1, startRow: 1 } });
    expect(SequenceEditorUtil.getSelectionFromPathProperties({
      alignmentWidth: engineMeta.alignmentWidth,
      endPath: { col: 4, row: 2, type: EDITOR_PATH_PROPERTIES_TYPE.CELL },
      readingFrame: 2,
      readingMode: READING_MODE.AMINO_ACIDS,
      startPath: { col: 2, row: 1, type: EDITOR_PATH_PROPERTIES_TYPE.CELL },
    })).toEqual({ cells: { endCol: 6, endRow: 2, startCol: 1, startRow: 1 } });
    expect(SequenceEditorUtil.getSelectionFromPathProperties({
      alignmentWidth: engineMeta.alignmentWidth,
      endPath: { col: 2, type: EDITOR_PATH_PROPERTIES_TYPE.RULER },
      readingFrame: 2,
      readingMode: READING_MODE.AMINO_ACIDS,
      startPath: { col: 2, type: EDITOR_PATH_PROPERTIES_TYPE.RULER },
    })).toEqual({ cols: [1, 2, 3] });
  });

  it('realigns existing amino-acid selections when the reading frame changes', () => {
    expect(SequenceEditorUtil.getAminoAcidAlignedSelection(
      { cells: { endCol: 5, endRow: 1, startCol: 3, startRow: 1 } },
      2,
      engineMeta.alignmentWidth,
    )).toEqual({ cells: { endCol: 6, endRow: 1, startCol: 1, startRow: 1 } });
    expect(SequenceEditorUtil.getAminoAcidAlignedSelection(
      { cells: { endCol: 0, endRow: 1, startCol: 0, startRow: 1 } },
      3,
      engineMeta.alignmentWidth,
    )).toEqual({ cells: { endCol: 4, endRow: 1, startCol: 0, startRow: 1 } });
    expect(SequenceEditorUtil.getAminoAcidAlignedSelection(
      { cols: [2, 5] },
      3,
      engineMeta.alignmentWidth,
    )).toEqual({ cols: [2, 3, 4, 5, 6, 7] });
    expect(SequenceEditorUtil.getAminoAcidAlignedSelection(
      { rows: [1, 2] },
      2,
      engineMeta.alignmentWidth,
    )).toEqual({ rows: [1, 2] });
  });

  it('returns undefined for incompatible selection path types', () => {
    expect(SequenceEditorUtil.getSelectionFromPathProperties({
      endPath: { col: 1, row: 1, type: EDITOR_PATH_PROPERTIES_TYPE.CELL },
      startPath: { row: 1, type: EDITOR_PATH_PROPERTIES_TYPE.LABEL },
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

describe('SequenceEditorUtil.drawCanvas search highlighting', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('highlights an amino-acid match across all three underlying cells per residue', () => {
    class MockPath2D {
      public closePath = vi.fn<() => void>();
      public rect = vi.fn<(x: number, y: number, width: number, height: number) => void>();
    }

    vi.stubGlobal('Path2D', MockPath2D);
    const strokedPaths: MockPath2D[] = [];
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
      stroke: vi.fn((path: MockPath2D) => {
        strokedPaths.push(path);
      }),
      translate: vi.fn(),
    };
    const canvasElement = {
      getContext: () => context,
      height: 100,
      width: 800,
    } as unknown as HTMLCanvasElement;
    const cols = 12;

    SequenceEditorUtil.drawCanvas({
      aminoAcidPalette: ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE,
      canvasElement,
      devicePixelRatio: 1,
      geometry: DEFAULT_GRID_GEOMETRY,
      meta: {
        alignmentWidth: cols,
        redoDepth: 0,
        revision: 0,
        sequenceCount: 1,
        undoDepth: 0,
      },
      nucleotidePalette: ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
      readingFrame: 1,
      readingMode: READING_MODE.AMINO_ACIDS,
      rowNames: ['sequence'],
      rowNamesStartRow: 0,
      scrollLeft: 0,
      scrollTop: 0,
      searchResult: {
        num_matches: 1,
        positions: [{ col: 1, matrix_type: MATRIX_TYPE.AMINO_ACID, row: 0 }],
        query: 'LYL',
        truncated: false,
      },
      searchResultHighlightedIndex: 0,
      selection: null,
      viewport: {
        aminoAcidCodonOverlay: Uint8Array.from('MMMLLLYYYLLL', character => character.codePointAt(0) ?? 0),
        bytes: Uint8Array.from('AAAAAAAAAAAA', character => character.codePointAt(0) ?? 0),
        cols,
        rows: 1,
        startCol: 0,
        startRow: 0,
      },
      viewportHeight: 100,
      viewportWidth: 800,
    });

    const [searchPath, highlightedSearchPath] = strokedPaths;
    expect(searchPath?.rect.mock.calls).toHaveLength(3);
    expect(searchPath?.rect.mock.calls.map(([x]) => x)).toEqual(
      Array.from(
        { length: 3 },
        (_, index) => DEFAULT_GRID_GEOMETRY.labelWidth
          + DEFAULT_GRID_GEOMETRY.dividerWidth
          + (3 + index * 3) * DEFAULT_GRID_GEOMETRY.cellWidth
          + 0.5,
      ),
    );
    expect(searchPath?.rect.mock.calls.map(([, , width]) => width)).toEqual(
      Array.from({ length: 3 }, () => 3 * DEFAULT_GRID_GEOMETRY.cellWidth - 1),
    );
    expect(highlightedSearchPath?.rect.mock.calls).toHaveLength(3);
    expect(highlightedSearchPath?.rect.mock.calls.map(([x]) => x)).toEqual(
      Array.from(
        { length: 3 },
        (_, index) => DEFAULT_GRID_GEOMETRY.labelWidth
          + DEFAULT_GRID_GEOMETRY.dividerWidth
          + (3 + index * 3) * DEFAULT_GRID_GEOMETRY.cellWidth
          + 1,
      ),
    );
    expect(highlightedSearchPath?.rect.mock.calls.map(([, , width]) => width)).toEqual(
      Array.from({ length: 3 }, () => 3 * DEFAULT_GRID_GEOMETRY.cellWidth - 2),
    );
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
      readingFrame: 1,
      readingMode: READING_MODE.NUCLEOTIDE,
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
      readingFrame: 1,
      readingMode: READING_MODE.NUCLEOTIDE,
      scrollContainer,
      searchResult: null,
      searchResultHighlightedIndex: null,
    });

    SequenceEditorUtil.scrollToSearchResult({
      geometry: DEFAULT_GRID_GEOMETRY,
      readingFrame: 1,
      readingMode: READING_MODE.NUCLEOTIDE,
      scrollContainer,
      searchResult,
      searchResultHighlightedIndex: 1,
    });
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it.each([
    [READING_MODE.AMINO_ACIDS, 1, 2, 6],
    [READING_MODE.AMINO_ACIDS, 2, 2, 4],
    [READING_MODE.AMINO_ACIDS_CONDENSED, 2, 2, 2],
  ])('scrolls to the displayed start column in %s, frame %s', (readingMode, readingFrame, matchCol, expectedCol) => {
    const scrollTo = vi.fn();
    const scrollContainer = {
      scrollLeft: 0,
      scrollTo,
      scrollTop: 0,
    } satisfies Pick<HTMLDivElement, 'scrollLeft' | 'scrollTo' | 'scrollTop'>;

    SequenceEditorUtil.scrollToSearchResult({
      geometry: DEFAULT_GRID_GEOMETRY,
      readingFrame,
      readingMode,
      scrollContainer,
      searchResult: {
        num_matches: 1,
        positions: [{ col: matchCol, matrix_type: MATRIX_TYPE.AMINO_ACID, row: 0 }],
        query: 'LYL',
        truncated: false,
      },
      searchResultHighlightedIndex: 0,
    });

    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
      left: expectedCol * DEFAULT_GRID_GEOMETRY.cellWidth,
      top: 0,
    });
  });
});
