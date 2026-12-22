import 'reflect-metadata';
import { LOADING_STATUS } from '@rivm-loculus-tools/common-frontend/models/fasta.models';
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {
  ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE,
  ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
} from '../../constants';
import {
  MATRIX_TYPE,
  READING_MODE,
} from '../../models/editor.models';
import {
  AminoAcidSymbol,
  NucleotideSymbol,
} from '../../models/palette.models';

const STORAGE_KEY = 'LOCULUS-SEQUENCE-EDITOR-Configuration';

const loadStore = async (persistedState?: null | object) => {
  localStorage.clear();
  if (persistedState !== undefined) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      state: persistedState,
      version: 1,
    }));
  }
  vi.resetModules();
  const { sequenceEditorStore } = await import(/* webpackChunkName: "sequence-editor-store" */ './sequenceEditorStore');
  return sequenceEditorStore;
};

describe('sequenceEditorStore', () => {
  it('starts with an empty nucleotide dataset and default palettes', async () => {
    const store = await loadStore();
    const state = store.getState();

    expect(state).toMatchObject({
      aminoAcidPalette: ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE,
      customAminoAcidPalette: {
        name: 'Custom',
        paletteColors: ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE.paletteColors,
      },
      customNucleotidePalette: {
        name: 'Custom',
        paletteColors: ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE.paletteColors,
      },
      diffHighlightingReferenceRow: 0,
      engineMeta: null,
      isDiffHighlightingEnabled: false,
      isRealigning: false,
      latestMessage: null,
      loadingStatus: LOADING_STATUS.IDLE,
      nucleotidePalette: ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
      readingFrame: 1,
      readingMode: READING_MODE.NUCLEOTIDE,
      searchQuery: '',
      searchResult: null,
      searchResultHighlightedIndex: null,
      selection: null,
    });
  });

  it('updates editor options and preserves diff highlighting across reading modes', async () => {
    const store = await loadStore();
    const state = store.getState();

    state.setIsDiffHighlightingEnabled(true);
    state.setReadingMode(READING_MODE.AMINO_ACIDS);
    expect(store.getState().isDiffHighlightingEnabled).toBe(true);
    state.setReadingMode(READING_MODE.AMINO_ACIDS_CONDENSED);
    expect(store.getState().isDiffHighlightingEnabled).toBe(true);
    state.setReadingMode(READING_MODE.NUCLEOTIDE);
    expect(store.getState().isDiffHighlightingEnabled).toBe(true);
    state.setReadingMode(READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS);
    expect(store.getState().isDiffHighlightingEnabled).toBe(true);

    store.getState().setDiffHighlightingReferenceRow(3);
    store.getState().setIsRealigning(true);
    store.getState().setLatestMessage('Alignment complete');
    store.getState().setEngineMeta({
      alignmentWidth: 4,
      redoDepth: 0,
      revision: 1,
      sequenceCount: 2,
      undoDepth: 1,
    });
    store.getState().setSelection({ rows: [1] });

    expect(store.getState()).toMatchObject({
      diffHighlightingReferenceRow: 3,
      engineMeta: { revision: 1 },
      isRealigning: true,
      latestMessage: 'Alignment complete',
      readingMode: READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS,
      selection: { rows: [1] },
    });
  });

  it('clears search results when the query is cleared and resets the highlighted index on new results', async () => {
    const store = await loadStore();
    const result = {
      num_matches: 1,
      positions: [{ col: 2, matrix_type: MATRIX_TYPE.NUCLEOTIDE, row: 1 }],
      query: 'G',
      truncated: false,
    };

    store.getState().setSearchResult(result);
    store.getState().setSearchResultHighlightedIndex(0);
    store.getState().setSearchResult(result);
    expect(store.getState().searchResultHighlightedIndex).toBeNull();

    store.getState().setSearchResultHighlightedIndex(0);
    store.getState().setSearchQuery('G');
    expect(store.getState().searchResultHighlightedIndex).toBe(0);
    store.getState().setSearchQuery('');
    expect(store.getState()).toMatchObject({
      searchQuery: '',
      searchResult: null,
      searchResultHighlightedIndex: null,
    });
  });

  it('updates selected and custom palettes and persists only palette configuration', async () => {
    const store = await loadStore();
    const aminoAcidPalette = {
      ...ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE,
      name: 'Selected amino acids',
    };
    const nucleotidePalette = {
      ...ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
      name: 'Selected nucleotides',
    };
    const customAminoAcidPalette = {
      ...aminoAcidPalette,
      name: 'Custom',
    };
    const customNucleotidePalette = {
      ...nucleotidePalette,
      name: 'Custom',
    };

    store.getState().setAminoAcidPalette(aminoAcidPalette);
    store.getState().setNucleotidePalette(nucleotidePalette);
    store.getState().setCustomAminoAcidPalette(customAminoAcidPalette);
    store.getState().setCustomNucleotidePalette(customNucleotidePalette);
    store.getState().setSearchQuery('not persisted');

    const persisted = (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as {
      state: Record<string, unknown>;
    }).state;
    expect(persisted).toEqual({
      aminoAcidPalette,
      customAminoAcidPalette,
      customNucleotidePalette,
      nucleotidePalette,
    });
    expect(store.getState().searchQuery).toBe('not persisted');
  });

  it('merges a persisted partial palette over defaults without losing unspecified symbols', async () => {
    const persistedEntry = {
      ...ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE.paletteColors[AminoAcidSymbol.A],
      background: '#123456',
    };
    const store = await loadStore({
      aminoAcidPalette: {
        name: 'Saved palette',
        paletteColors: { [AminoAcidSymbol.A]: persistedEntry },
      },
    });
    const palette = store.getState().aminoAcidPalette;

    expect(palette.name).toBe('Saved palette');
    expect(palette.paletteColors[AminoAcidSymbol.A]).toEqual(persistedEntry);
    expect(palette.paletteColors[AminoAcidSymbol.C]).toEqual(
      ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE.paletteColors[AminoAcidSymbol.C],
    );
  });

  it('ignores a non-object persisted state and retains defaults', async () => {
    const store = await loadStore(null);

    expect(store.getState().aminoAcidPalette).toEqual(ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE);
    expect(store.getState().nucleotidePalette).toEqual(ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE);
  });

  it('resets the loaded dataset and editor state while retaining palette choices', async () => {
    const store = await loadStore();
    const aminoAcidPalette = {
      ...ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE,
      name: 'Saved amino acids',
    };
    const nucleotidePalette = {
      ...ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
      name: 'Saved nucleotides',
    };
    const customAminoAcidPalette = {
      ...aminoAcidPalette,
      name: 'Custom',
    };
    const customNucleotidePalette = {
      ...nucleotidePalette,
      name: 'Custom',
    };

    store.getState().setAminoAcidPalette(aminoAcidPalette);
    store.getState().setNucleotidePalette(nucleotidePalette);
    store.getState().setCustomAminoAcidPalette(customAminoAcidPalette);
    store.getState().setCustomNucleotidePalette(customNucleotidePalette);
    await store.getState().setData('>sequence\nACGT');
    store.getState().setEngineMeta({
      alignmentWidth: 4,
      redoDepth: 1,
      revision: 2,
      sequenceCount: 1,
      undoDepth: 3,
    });
    store.getState().setIsDiffHighlightingEnabled(true);
    store.getState().setSearchResult({
      num_matches: 1,
      positions: [{ col: 0, matrix_type: MATRIX_TYPE.NUCLEOTIDE, row: 0 }],
      query: 'A',
      truncated: false,
    });

    store.getState().resetDataset();

    expect(store.getState()).toMatchObject({
      aminoAcidPalette,
      customAminoAcidPalette,
      customNucleotidePalette,
      engineMeta: null,
      isDiffHighlightingEnabled: false,
      nucleotidePalette,
      parsedFasta: null,
      rawFasta: '',
      readingMode: READING_MODE.NUCLEOTIDE,
      searchResult: null,
    });
  });

  it('keeps persisted nucleotide colors and name when loading a partial stored palette', async () => {
    const persistedEntry = {
      ...ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE.paletteColors[NucleotideSymbol.A],
      foreground: '#654321',
    };
    const store = await loadStore({
      nucleotidePalette: {
        name: 'Saved nucleotide palette',
        paletteColors: { [NucleotideSymbol.A]: persistedEntry },
      },
    });

    expect(store.getState().nucleotidePalette.name).toBe('Saved nucleotide palette');
    expect(store.getState().nucleotidePalette.paletteColors[NucleotideSymbol.A]).toEqual(persistedEntry);
    expect(store.getState().nucleotidePalette.paletteColors[NucleotideSymbol.C]).toEqual(
      ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE.paletteColors[NucleotideSymbol.C],
    );
  });
});
