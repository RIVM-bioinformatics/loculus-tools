import { createStore } from 'zustand';
import {
  createJSONStorage,
  persist,
} from 'zustand/middleware';
import type {
  FastaDataStoreActions,
  FastaDataStoreState,
} from '@rivm-loculus-tools/common-frontend/stores/fastaDataStore';
import {
  createFastaDataStoreActions,
  createFastaDataStoreInitialState,
} from '@rivm-loculus-tools/common-frontend/stores/fastaDataStore';

import { READING_MODE } from '../../models/editor.models';
import type {
  EditorSelection,
  EngineMeta,
  EngineSearchResult,
} from '../../models/editor.models';
import {
  ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE,
  ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
} from '../../constants';
import { CUSTOM_PALETTE_NAME } from '../../models/palette.models';
import type {
  AminoAcidPalette,
  NucleotidePalette,
  PaletteEntry,
} from '../../models/palette.models';

export type SequenceEditorStore = SequenceEditorStoreActions & SequenceEditorStoreState;

export interface SequenceEditorStoreActions extends FastaDataStoreActions {
  setAminoAcidPalette: (palette: AminoAcidPalette) => void;
  setCustomAminoAcidPalette: (palette: AminoAcidPalette) => void;
  setCustomNucleotidePalette: (palette: NucleotidePalette) => void;
  setDiffHighlightingReferenceRow: (row: number) => void;
  setEngineMeta: (meta: EngineMeta | null) => void;
  setIsDiffHighlightingEnabled: (isDiffHighlightingEnabled: boolean) => void;
  setIsRealigning: (isRealigning: boolean) => void;
  setLatestMessage: (message: null | string) => void;
  setNucleotidePalette: (palette: NucleotidePalette) => void;
  setReadingMode: (readingMode: READING_MODE) => void;
  setSearchQuery: (query: string) => void;
  setSearchResult: (results: EngineSearchResult | null) => void;
  setSearchResultHighlightedIndex: (index: null | number) => void;
  setSelection: (selection: EditorSelection | null) => void;
}

export type SequenceEditorStoreInternalState = {
  aminoAcidPalette: AminoAcidPalette;
  customAminoAcidPalette: AminoAcidPalette;
  customNucleotidePalette: NucleotidePalette;
  diffHighlightingReferenceRow: number;
  engineMeta: EngineMeta | null;
  isDiffHighlightingEnabled: boolean;
  isRealigning: boolean;
  latestMessage: null | string;
  nucleotidePalette: NucleotidePalette;
  readingFrame: 1 | 2 | 3;
  readingMode: READING_MODE;
  searchQuery: string;
  searchResult: EngineSearchResult | null;
  searchResultHighlightedIndex: null | number;
  selection: EditorSelection | null;
};

export type SequenceEditorStoreState = FastaDataStoreState & SequenceEditorStoreInternalState;

type PaletteWithColors<TSymbol extends string> = {
  name: string;
  paletteColors: Record<TSymbol, PaletteEntry>;
};

type PersistedPaletteState = Partial<Pick<
  SequenceEditorStoreState,
  'aminoAcidPalette' | 'customAminoAcidPalette' | 'customNucleotidePalette' | 'nucleotidePalette'
>>;

const mergePalette = <TSymbol extends string>(
  currentPalette: PaletteWithColors<TSymbol>,
  persistedPalette?: PaletteWithColors<TSymbol>,
): PaletteWithColors<TSymbol> => ({
  ...currentPalette,
  ...persistedPalette,
  paletteColors: {
    ...currentPalette.paletteColors,
    ...persistedPalette?.paletteColors,
  },
});

const createInitialState = (): SequenceEditorStoreInternalState => ({
  aminoAcidPalette: ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE,
  customAminoAcidPalette: {
    name: CUSTOM_PALETTE_NAME,
    paletteColors: { ...ALI_VIEW_DEFAULT_AMINO_ACID_PALETTE.paletteColors },
  },
  customNucleotidePalette: {
    name: CUSTOM_PALETTE_NAME,
    paletteColors: { ...ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE.paletteColors },
  },
  diffHighlightingReferenceRow: 0,
  engineMeta: null,
  isDiffHighlightingEnabled: false,
  isRealigning: false,
  latestMessage: null,
  nucleotidePalette: ALI_VIEW_DEFAULT_NUCLEOTIDE_PALETTE,
  readingFrame: 1,
  readingMode: READING_MODE.NUCLEOTIDE,
  searchQuery: '',
  searchResult: null,
  searchResultHighlightedIndex: null,
  selection: null,
});

const createSequenceEditorStoreInitialState = (): SequenceEditorStoreState => ({
  ...createFastaDataStoreInitialState(),
  ...createInitialState(),
});

export const sequenceEditorStore = createStore<SequenceEditorStore>()(
  persist(
    (set, get) => {
      const initialState = createSequenceEditorStoreInitialState();
      const fastaDataStoreActions = createFastaDataStoreActions({ get, set });

      return {
        ...initialState,
        ...fastaDataStoreActions,
        resetDataset: () => {
          fastaDataStoreActions.resetDataset();
          set({
            ...createInitialState(),
            aminoAcidPalette: get().aminoAcidPalette,
            customAminoAcidPalette: get().customAminoAcidPalette,
            customNucleotidePalette: get().customNucleotidePalette,
            nucleotidePalette: get().nucleotidePalette,
          });
        },
        setAminoAcidPalette: (palette: AminoAcidPalette) => set({ aminoAcidPalette: palette }),
        setCustomAminoAcidPalette: (palette: AminoAcidPalette) => set({ customAminoAcidPalette: palette }),
        setCustomNucleotidePalette: (palette: NucleotidePalette) => set({ customNucleotidePalette: palette }),
        setDiffHighlightingReferenceRow: (diffHighlightingReferenceRow: number) => set({ diffHighlightingReferenceRow }),
        setEngineMeta: (engineMeta: EngineMeta | null) => set({ engineMeta }),
        setIsDiffHighlightingEnabled: (isDiffHighlightingEnabled: boolean) => set({ isDiffHighlightingEnabled }),
        setIsRealigning: (isRealigning: boolean) => set({ isRealigning }),
        setLatestMessage: (message: null | string) => set({ latestMessage: message }),
        setNucleotidePalette: (palette: NucleotidePalette) => set({ nucleotidePalette: palette }),
        setReadingMode: (readingMode: READING_MODE) => {
          const { setIsDiffHighlightingEnabled } = get();
          set({ readingMode });
          if (readingMode !== READING_MODE.NUCLEOTIDE && readingMode !== READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS) {
            setIsDiffHighlightingEnabled(false);
          }
        },
        setSearchQuery: (query: string) => {
          const { setSearchResult, setSearchResultHighlightedIndex: setSearchResultsHighlightedIndex } = get();
          set({ searchQuery: query });
          if (!query) {
            setSearchResultsHighlightedIndex(null);
            setSearchResult(null);
          }
        },
        setSearchResult: (results: EngineSearchResult | null) => {
          const { setSearchResultHighlightedIndex: setSearchResultsHighlightedIndex } = get();
          set({ searchResult: results });
          setSearchResultsHighlightedIndex(null);
        },
        setSearchResultHighlightedIndex: (index: null | number) => set({ searchResultHighlightedIndex: index }),
        setSelection: (selection: EditorSelection | null) => set({ selection }),
      };
    },
    {
      merge: (persistedState, currentState) => {
        const persisted = (
          typeof persistedState === 'object' && persistedState !== null
            ? persistedState
            : {}
        ) as PersistedPaletteState;

        return {
          ...currentState,
          ...persisted,
          aminoAcidPalette: mergePalette(currentState.aminoAcidPalette, persisted.aminoAcidPalette),
          customAminoAcidPalette: mergePalette(currentState.customAminoAcidPalette, persisted.customAminoAcidPalette),
          customNucleotidePalette: mergePalette(currentState.customNucleotidePalette, persisted.customNucleotidePalette),
          nucleotidePalette: mergePalette(currentState.nucleotidePalette, persisted.nucleotidePalette),
        };
      },
      name: 'LOCULUS-SEQUENCE-EDITOR-Configuration',
      partialize: (state) => ({
        aminoAcidPalette: state.aminoAcidPalette,
        customAminoAcidPalette: state.customAminoAcidPalette,
        customNucleotidePalette: state.customNucleotidePalette,
        nucleotidePalette: state.nucleotidePalette,
      }),
      storage: createJSONStorage(() => localStorage),
      version: 1,
    },
  ),
);
