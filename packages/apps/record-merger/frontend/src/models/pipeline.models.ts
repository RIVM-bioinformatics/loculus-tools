export enum PIPELINE_STATUS {
  ALIGNING = 'ALIGNING',
  CALLING_CONSENSUS = 'CALLING_CONSENSUS',
  ERROR = 'ERROR',
  IDLE = 'IDLE',
  SORTING_INDEXING = 'SORTING_INDEXING',
  SUCCESS = 'SUCCESS',
}

export const isPipelineRunning = (status: PIPELINE_STATUS): boolean => (
  status === PIPELINE_STATUS.ALIGNING ||
  status === PIPELINE_STATUS.SORTING_INDEXING ||
  status === PIPELINE_STATUS.CALLING_CONSENSUS
);

export type AlignmentResult = {
  baiBlobUrl: string;
  bamBlobUrl: string;
  executionTimeMs: number;
  preset: Minimap2Preset;
  referenceFaiBlobUrl: string;
  referenceFastaBlobUrl: string;
  referenceId: string;
  referenceLength: number;
  selectedIds: string[];
  selectedSubmissionIds: string[];
};

export type ConsensusParams = {
  callAmbiguous: boolean;
  callFract: number;
  hetFract: number;
  minDepth: number;
  preset: Minimap2Preset;
  showDel: boolean;
  showIns: boolean;
};

export type ConsensusResult = {
  consensusAlignments: ConsensusSamAlignment[];
  consensusBaiBlobUrl: null | string;
  consensusBamBlobUrl: null | string;
  consensusFasta: string;
  consensusHeader: string;
  consensusSequence: string;
  executionTimeMs: number;
  params: ConsensusParams;
  referenceId: string;
  selectedIds: string[];
  selectedSubmissionIds: string[];
};

export type ConsensusSamAlignment = {
  cigar: string;
  flag: number;
  refStart: number;
  seq: string;
};

export type GenomeLocus = {
  chr: string;
  end: number;
  start: number;
};

export type Minimap2Preset = 'asm10' | 'asm20' | 'asm5' | 'map-ont' | 'sr';

export type RecordMergerStep =
  | 'INSPECT_ALIGNMENT'
  | 'REVIEW_MERGE'
  | 'SELECT_RECORDS'
  | 'UPLOAD_COMBINED';
