import { container } from 'tsyringe';
import { createStore } from 'zustand';
import type { FastaParseResult } from '@rivm-loculus-tools/common-frontend/models/fasta.models';
import { LOADING_STATUS } from '@rivm-loculus-tools/common-frontend/models/fasta.models';
import type { MetadataParseResult } from '@rivm-loculus-tools/common-frontend/models/metadata.models';
import type {
  FastaDataStoreActions,
  FastaDataStoreState,
} from '@rivm-loculus-tools/common-frontend/stores/fastaDataStore';
import {
  createFastaDataStoreActions,
  createFastaDataStoreInitialState,
} from '@rivm-loculus-tools/common-frontend/stores/fastaDataStore';
import { FastaUtil } from '@rivm-loculus-tools/common-frontend/utils/FastaUtil';
import { MetaDataUtil } from '@rivm-loculus-tools/common-frontend/utils/MetaDataUtil';

import { RecordMergerAioliService } from '../../classes/services/RecordMergerAioliService';
import type {
  AlignmentResult,
  ConsensusParams,
  ConsensusResult,
  RecordMergerStep,
} from '../../models/pipeline.models';
import {
  isPipelineRunning,
  PIPELINE_STATUS,
} from '../../models/pipeline.models';
import {
  buildInitialMergedMetadataValues,
  buildMergedMetadataFromSourceRecord,
  computeSourceOptionsByColumn,
  evaluateMetadataMergeState,
  getDefaultCombinedRecordId,
  getDerivedFieldPolicy,
  getMetadataColumns,
  resolveSourceIdsForColumn,
  resolveSourceSubmissionIds,
} from '../../utils/MetadataMergeUtil';

export type { RecordMergerStep };

export type RecordMergerStore = RecordMergerStoreActions & RecordMergerStoreState;

export interface RecordMergerStoreActions extends FastaDataStoreActions {
  applySourceRecordMetadata: (sourceRecordId: string) => void;
  clearSelection: () => void;
  resetDataset: () => void;
  resetMergedMetadata: (selectedIds?: string[]) => void;
  resetPipeline: () => void;
  runAlignment: () => Promise<AlignmentResult | null>;
  runConsensus: () => Promise<ConsensusResult | null>;
  selectSequences: (ids: string[]) => void;
  setActiveStep: (step: RecordMergerStep) => void;
  setConsensusParams: (params: Partial<ConsensusParams>) => void;
  setFilterColumn: (column: null | string) => void;
  setFilterValue: (value: string) => void;
  setMergedMetadataValue: (column: string, value: string) => void;
  setMergerData: (
    fastas: string | string[],
    referenceFasta: string,
    tsv?: string,
  ) => Promise<{ fastaResult: FastaParseResult; metadataResult?: MetadataParseResult; referenceResult: FastaParseResult }>;
  setSearchQuery: (query: string) => void;
  toggleSequenceSelection: (id: string) => void;
}

export interface RecordMergerStoreState extends FastaDataStoreState {
  activeStep: RecordMergerStep;
  alignmentResult: AlignmentResult | null;
  combinedRecordId: string;
  consensusResult: ConsensusResult | null;
  filterColumn: null | string;
  filterValue: string;
  mergedMetadataValues: Record<string, string>;
  parsedReferenceFasta: FastaParseResult | null;
  pipelineError: null | string;
  pipelineParams: ConsensusParams;
  pipelineStatus: PIPELINE_STATUS;
  rawReferenceFasta: string;
  searchQuery: string;
  selectedSequenceIds: string[];
}

const revokeAlignmentUrls = (result: AlignmentResult | null): void => {
  if (!result) {
    return;
  }
  URL.revokeObjectURL(result.bamBlobUrl);
  URL.revokeObjectURL(result.baiBlobUrl);
  URL.revokeObjectURL(result.referenceFastaBlobUrl);
  URL.revokeObjectURL(result.referenceFaiBlobUrl);
};

const revokeConsensusUrls = (result: ConsensusResult | null): void => {
  if (!result) {
    return;
  }
  if (result.consensusBamBlobUrl) {
    URL.revokeObjectURL(result.consensusBamBlobUrl);
  }
  if (result.consensusBaiBlobUrl) {
    URL.revokeObjectURL(result.consensusBaiBlobUrl);
  }
};

const createDefaultConsensusParams = (): ConsensusParams => ({
  callAmbiguous: true,
  callFract: 0.5,
  hetFract: 0.5,
  minDepth: 1,
  preset: 'map-ont',
  showDel: false,
  showIns: true,
});

const createRecordMergerStoreInitialState = (): RecordMergerStoreState => ({
  ...createFastaDataStoreInitialState(),
  activeStep: 'SELECT_RECORDS',
  alignmentResult: null,
  combinedRecordId: '',
  consensusResult: null,
  filterColumn: null,
  filterValue: '',
  mergedMetadataValues: {},
  parsedReferenceFasta: null,
  pipelineError: null,
  pipelineParams: createDefaultConsensusParams(),
  pipelineStatus: PIPELINE_STATUS.IDLE,
  rawReferenceFasta: '',
  searchQuery: '',
  selectedSequenceIds: [],
});

const areSameIdLists = (a: string[] | undefined, b: string[]): boolean => {
  if (a?.length !== b.length) {
    return false;
  }
  return a.every((id, index) => id === b[index]);
};

const buildSourceIdsByColumn = (
  columns: string[],
  selectedIds: string[],
  parsedMetadata: MetadataParseResult | null,
  matchKeyField: null | string,
): Record<string, string[]> => {
  const sourceIdsByColumn: Record<string, string[]> = {};
  for (const col of columns) {
    if (getDerivedFieldPolicy(col)?.strategy === 'mergedSourceIds') {
      sourceIdsByColumn[col] = resolveSourceIdsForColumn(selectedIds, parsedMetadata, matchKeyField, col);
    }
  }
  return sourceIdsByColumn;
};

export const recordMergerStore = createStore<RecordMergerStore>((set, get) => {
  const initialState = createRecordMergerStoreInitialState();
  const fastaDataStoreActions = createFastaDataStoreActions({ get, set });
  let activeAioliService: null | RecordMergerAioliService = null;
  let pipelineRunId = 0;

  return {
    ...initialState,
    ...fastaDataStoreActions,
    applySourceRecordMetadata: (sourceRecordId: string) => {
      const {
        combinedRecordId,
        consensusResult,
        matchKeyField,
        mergedMetadataValues,
        parsedMetadata,
      } = get();
      const columns = getMetadataColumns(parsedMetadata);
      const sourceRecord = MetaDataUtil.getRecordForSample(parsedMetadata, sourceRecordId, matchKeyField);
      const sourceRecordIds = consensusResult?.selectedIds ?? [];
      const sourceSubmissionIds = consensusResult?.selectedSubmissionIds ?? [];
      const sourceOptions = computeSourceOptionsByColumn(
        columns,
        sourceRecordIds,
        parsedMetadata,
        matchKeyField,
      );
      const sourceIdsByColumn = buildSourceIdsByColumn(
        columns,
        sourceRecordIds,
        parsedMetadata,
        matchKeyField,
      );
      const fallbackRecordId = combinedRecordId || getDefaultCombinedRecordId(sourceSubmissionIds);
      set({
        combinedRecordId: fallbackRecordId,
        mergedMetadataValues: buildMergedMetadataFromSourceRecord(
          columns,
          sourceRecord,
          mergedMetadataValues,
          sourceSubmissionIds,
          sourceOptions,
          sourceIdsByColumn,
        ),
      });
    },
    clearSelection: () => set({ selectedSequenceIds: [] }),
    resetDataset: () => {
      get().resetPipeline();
      fastaDataStoreActions.resetDataset();
      set({
        activeStep: 'SELECT_RECORDS',
        combinedRecordId: '',
        filterColumn: null,
        filterValue: '',
        mergedMetadataValues: {},
        parsedReferenceFasta: null,
        rawReferenceFasta: '',
        searchQuery: '',
        selectedSequenceIds: [],
      });
    },
    resetMergedMetadata: (selectedIds?: string[]) => {
      const {
        alignmentResult,
        consensusResult,
        matchKeyField,
        parsedMetadata,
        selectedSequenceIds,
      } = get();
      const ids = selectedIds ?? consensusResult?.selectedIds ?? alignmentResult?.selectedIds ?? selectedSequenceIds;
      const columns = getMetadataColumns(parsedMetadata);
      const submissionIds = resolveSourceSubmissionIds(ids, parsedMetadata, matchKeyField);
      const defaultRecordId = getDefaultCombinedRecordId(submissionIds);
      const sourceOptions = computeSourceOptionsByColumn(columns, ids, parsedMetadata, matchKeyField);
      const sourceIdsByColumn = buildSourceIdsByColumn(columns, ids, parsedMetadata, matchKeyField);
      set({
        combinedRecordId: defaultRecordId,
        mergedMetadataValues: buildInitialMergedMetadataValues(
          columns,
          sourceOptions,
          submissionIds,
          sourceIdsByColumn,
        ),
      });
    },
    resetPipeline: () => {
      pipelineRunId += 1;
      void activeAioliService?.dispose();
      revokeAlignmentUrls(get().alignmentResult);
      revokeConsensusUrls(get().consensusResult);
      set({
        activeStep: 'SELECT_RECORDS',
        alignmentResult: null,
        combinedRecordId: '',
        consensusResult: null,
        mergedMetadataValues: {},
        pipelineError: null,
        pipelineStatus: PIPELINE_STATUS.IDLE,
      });
    },
    runAlignment: async () => {
      const {
        alignmentResult: previousAlignment,
        consensusResult: previousConsensus,
        parsedFasta,
        parsedReferenceFasta,
        pipelineParams,
        pipelineStatus,
        selectedSequenceIds,
      } = get();

      if (isPipelineRunning(pipelineStatus)) {
        return null;
      }

      const referenceSequence = parsedReferenceFasta?.sequences?.[0];
      if (!referenceSequence) {
        const message = 'Please load a valid reference FASTA sequence before running alignment.';
        set({ pipelineError: message, pipelineStatus: PIPELINE_STATUS.ERROR });
        return null;
      }

      const selectedSet = new Set(selectedSequenceIds);
      const selectedSequences = (parsedFasta?.sequences ?? []).filter((seq) => selectedSet.has(seq.id));
      if (selectedSequences.length === 0) {
        const message = 'Select at least one input FASTA record to align.';
        set({ pipelineError: message, pipelineStatus: PIPELINE_STATUS.ERROR });
        return null;
      }

      const runId = ++pipelineRunId;
      revokeAlignmentUrls(previousAlignment);
      revokeConsensusUrls(previousConsensus);
      set({
        alignmentResult: null,
        consensusResult: null,
        pipelineError: null,
        pipelineStatus: PIPELINE_STATUS.ALIGNING,
      });

      const service = container.resolve(RecordMergerAioliService);
      activeAioliService = service;
      let alignmentResult: AlignmentResult;

      try {
        const selectedSubmissionIds = resolveSourceSubmissionIds(
          selectedSequences.map((sequence) => sequence.id),
          get().parsedMetadata,
          get().matchKeyField,
        );
        alignmentResult = await service.runAlignment({
          onStageChange: (stage) => {
            if (runId === pipelineRunId) {
              set({ pipelineStatus: stage });
            }
          },
          preset: pipelineParams.preset,
          referenceSequence,
          selectedSequences,
          selectedSubmissionIds,
        });
      } catch (err: unknown) {
        if (runId !== pipelineRunId) {
          return null;
        }
        console.error('[recordMergerStore] Error during Biowasm alignment execution:', err);
        const message = err instanceof Error ? err.message : 'Failed to execute sequence alignment.';
        set({
          pipelineError: message,
          pipelineStatus: PIPELINE_STATUS.ERROR,
        });
        return null;
      }

      if (runId !== pipelineRunId) {
        revokeAlignmentUrls(alignmentResult);
        return null;
      }

      const shouldReinitMetadata =
        !areSameIdLists(previousAlignment?.selectedIds, alignmentResult.selectedIds) ||
        Object.keys(get().mergedMetadataValues).length === 0;

      if (shouldReinitMetadata) {
        get().resetMergedMetadata(alignmentResult.selectedIds);
      }

      set({
        activeStep: 'INSPECT_ALIGNMENT',
        alignmentResult,
        pipelineError: null,
        pipelineStatus: PIPELINE_STATUS.CALLING_CONSENSUS,
      });

      try {
        const consensusResult = await service.runConsensus({
          alignmentResult,
          onStageChange: (stage) => {
            if (runId === pipelineRunId) {
              set({ pipelineStatus: stage });
            }
          },
          params: get().pipelineParams,
        });

        if (runId !== pipelineRunId) {
          revokeConsensusUrls(consensusResult);
          return null;
        }

        set({
          activeStep: 'INSPECT_ALIGNMENT',
          consensusResult,
          pipelineError: null,
          pipelineStatus: PIPELINE_STATUS.SUCCESS,
        });
      } catch (err: unknown) {
        if (runId !== pipelineRunId) {
          return null;
        }
        console.error('[recordMergerStore] Error during consensus calling:', err);
        const message = err instanceof Error ? err.message : 'Failed to call consensus sequence.';
        set({
          activeStep: 'INSPECT_ALIGNMENT',
          consensusResult: null,
          pipelineError: message,
          pipelineStatus: PIPELINE_STATUS.ERROR,
        });
      }

      return alignmentResult;
    },
    runConsensus: async () => {
      const {
        alignmentResult,
        consensusResult: previousConsensus,
        pipelineParams,
        pipelineStatus,
      } = get();
      if (isPipelineRunning(pipelineStatus)) {
        return null;
      }
      if (!alignmentResult) {
        const message = 'Please run sequence alignment before calling consensus.';
        set({ pipelineError: message, pipelineStatus: PIPELINE_STATUS.ERROR });
        return null;
      }

      const runId = ++pipelineRunId;
      set({
        pipelineError: null,
        pipelineStatus: PIPELINE_STATUS.CALLING_CONSENSUS,
      });

      try {
        const service = container.resolve(RecordMergerAioliService);
        activeAioliService = service;
        const result = await service.runConsensus({
          alignmentResult,
          onStageChange: (stage) => {
            if (runId === pipelineRunId) {
              set({ pipelineStatus: stage });
            }
          },
          params: pipelineParams,
        });

        if (runId !== pipelineRunId) {
          revokeConsensusUrls(result);
          return null;
        }

        set({
          activeStep: 'INSPECT_ALIGNMENT',
          consensusResult: result,
          pipelineError: null,
          pipelineStatus: PIPELINE_STATUS.SUCCESS,
        });
        revokeConsensusUrls(previousConsensus);
        return result;
      } catch (err: unknown) {
        if (runId !== pipelineRunId) {
          return null;
        }
        console.error('[recordMergerStore] Error during consensus calling:', err);
        const message = err instanceof Error ? err.message : 'Failed to call consensus sequence.';
        set({
          activeStep: 'INSPECT_ALIGNMENT',
          pipelineError: message,
          pipelineStatus: PIPELINE_STATUS.ERROR,
        });
        return null;
      }
    },
    selectSequences: (ids: string[]) => set({ selectedSequenceIds: Array.from(new Set(ids)) }),
    setActiveStep: (step: RecordMergerStep) => {
      if (step === 'UPLOAD_COMBINED') {
        const {
          consensusResult,
          matchKeyField,
          mergedMetadataValues,
          parsedMetadata,
        } = get();
        if (!consensusResult) {
          return;
        }
        const { unresolvedCount } = evaluateMetadataMergeState({
          matchKeyField,
          mergedValues: mergedMetadataValues,
          parsedMetadata,
          selectedIds: consensusResult.selectedIds,
        });
        if (unresolvedCount > 0) {
          return;
        }
      }
      set({ activeStep: step });
    },
    setConsensusParams: (params: Partial<ConsensusParams>) => {
      set((state) => ({
        pipelineParams: {
          ...state.pipelineParams,
          ...params,
        },
      }));
    },
    setFilterColumn: (column: null | string) => set({ filterColumn: column, filterValue: '' }),
    setFilterValue: (value: string) => set({ filterValue: value }),
    setMergedMetadataValue: (column: string, value: string) => {
      set((state) => ({
        mergedMetadataValues: {
          ...state.mergedMetadataValues,
          [column]: value,
        },
      }));
    },
    setMergerData: async (fastas: string | string[], referenceFasta: string, tsv?: string) => {
      let mergedFasta: string;
      let parsedReference: FastaParseResult;

      try {
        mergedFasta = Array.isArray(fastas) ? FastaUtil.mergeFastas(fastas) : fastas;
        parsedReference = FastaUtil.parseFasta(referenceFasta);
        if (parsedReference.error || parsedReference.sequences.length === 0) {
          throw new Error(parsedReference.error ?? 'Reference FASTA contains no valid sequences.');
        }
        if (parsedReference.sequences.length !== 1) {
          throw new Error(
            `The record merger currently supports a single reference sequence, but the reference FASTA contains ${parsedReference.sequences.length}.`,
          );
        }
      } catch (err: unknown) {
        get().resetDataset();
        const message = err instanceof Error ? err.message : 'Failed to parse input FASTA or reference FASTA.';
        set({
          loadingError: message,
          loadingStatus: LOADING_STATUS.ERROR,
        });
        throw err;
      }

      get().resetPipeline();
      const result = await fastaDataStoreActions.setData(mergedFasta, tsv);
      const selectedSequenceIds = result.fastaResult.sequences.map((seq) => seq.id);

      set({
        activeStep: 'SELECT_RECORDS',
        filterColumn: null,
        filterValue: '',
        parsedReferenceFasta: parsedReference,
        rawReferenceFasta: referenceFasta,
        searchQuery: '',
        selectedSequenceIds,
      });

      return {
        ...result,
        referenceResult: parsedReference,
      };
    },
    setSearchQuery: (query: string) => set({ searchQuery: query }),
    toggleSequenceSelection: (id: string) => {
      set((state) => {
        const exists = state.selectedSequenceIds.includes(id);
        return {
          selectedSequenceIds: exists
            ? state.selectedSequenceIds.filter((item) => item !== id)
            : [...state.selectedSequenceIds, id],
        };
      });
    },
  };
});
