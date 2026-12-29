import type {
  ConsensusResult,
  ConsensusSamAlignment,
  GenomeLocus,
} from '../../models/pipeline.models';
import {
  forEachCigarOperation,
  IUPAC_AMBIGUITY_DESCRIPTIONS,
  parseSamAlignments,
  SAM_SECONDARY_FLAG,
  SAM_UNMAPPED_FLAG,
} from '../SamAlignmentUtil';

export { IUPAC_AMBIGUITY_DESCRIPTIONS };

export type BaseCounts = {
  a: number;
  c: number;
  g: number;
  iupac: number;
  n: number;
  other: number;
  t: number;
};

export type ConsensusLocusSlice = {
  bases: string;
  deletionCount: number;
  end: number;
  insertionCount: number;
  isAlignedSlice: boolean;
  isFullGenome: boolean;
  start: number;
};

export const computeBaseCounts = (sequence: string): BaseCounts => {
  const counts: BaseCounts = { a: 0, c: 0, g: 0, iupac: 0, n: 0, other: 0, t: 0 };
  for (const ch of sequence.toUpperCase()) {
    if (ch === 'A') {
      counts.a += 1;
    } else if (ch === 'C') {
      counts.c += 1;
    } else if (ch === 'G') {
      counts.g += 1;
    } else if (ch === 'T' || ch === 'U') {
      counts.t += 1;
    } else if (ch === 'N') {
      counts.n += 1;
    } else if (ch in IUPAC_AMBIGUITY_DESCRIPTIONS) {
      counts.iupac += 1;
    } else {
      counts.other += 1;
    }
  }
  return counts;
};

/**
 * Extracts primary and supplementary reference-anchored alignments from SAM text
 * so genomic reference windows can be mapped onto the called consensus sequence.
 */
export const parseConsensusSamAlignments = (samText: string): ConsensusSamAlignment[] => (
  parseSamAlignments(samText, {
    excludeFlags: SAM_UNMAPPED_FLAG | SAM_SECONDARY_FLAG,
    minFields: 10,
  })
    .map(({ cigar, flag, refStart, seq }) => ({ cigar, flag, refStart, seq }))
    .sort((a, b) => a.refStart - b.refStart)
);

/**
 * Maps a 1-based inclusive IGV reference locus onto the corresponding slice of
 * the called consensus sequence using its SAM CIGAR alignment when available.
 */
export const extractConsensusForLocus = (
  consensusResult: ConsensusResult,
  locus: GenomeLocus,
  referenceLength: number,
): ConsensusLocusSlice => {
  const safeRefLength = Math.max(1, referenceLength);
  const start = Math.min(safeRefLength, Math.max(1, Math.floor(locus.start)));
  const end = Math.min(safeRefLength, Math.max(start, Math.ceil(locus.end)));
  const isFullGenome = start <= 1 && end >= safeRefLength;

  if (isFullGenome) {
    return {
      bases: consensusResult.consensusSequence,
      deletionCount: 0,
      end: safeRefLength,
      insertionCount: 0,
      isAlignedSlice: false,
      isFullGenome: true,
      start: 1,
    };
  }

  const { consensusAlignments, consensusSequence, params } = consensusResult;

  if (consensusAlignments.length === 0) {
    return {
      bases: consensusSequence.slice(Math.max(0, start - 1), Math.min(consensusSequence.length, end)),
      deletionCount: 0,
      end,
      insertionCount: 0,
      isAlignedSlice: false,
      isFullGenome: false,
      start,
    };
  }

  const chunks: string[] = [];
  let deletionCount = 0;
  let insertionCount = 0;
  let lastEmittedRefPos = start - 1;

  for (const alignment of consensusAlignments) {
    const effectiveStart = Math.max(start, lastEmittedRefPos + 1);
    if (effectiveStart > end) {
      break;
    }

    let refPos = alignment.refStart;
    let queryPos = 0;

    forEachCigarOperation(alignment.cigar, ({ length: opLen, op }) => {
      if (op === 'M' || op === '=' || op === 'X') {
        const opRefEnd = refPos + opLen - 1;
        if (opRefEnd >= effectiveStart && refPos <= end) {
          const ovStart = Math.max(refPos, effectiveStart);
          const ovEnd = Math.min(opRefEnd, end);
          const qStart = queryPos + (ovStart - refPos);
          const qEnd = queryPos + (ovEnd - refPos) + 1;
          chunks.push(alignment.seq.slice(qStart, qEnd));
          lastEmittedRefPos = Math.max(lastEmittedRefPos, ovEnd);
        }
        refPos += opLen;
        queryPos += opLen;
      } else if (op === 'I') {
        if (refPos >= effectiveStart && refPos <= end) {
          chunks.push(alignment.seq.slice(queryPos, queryPos + opLen));
          insertionCount += opLen;
        }
        queryPos += opLen;
      } else if (op === 'D' || op === 'N') {
        const opRefEnd = refPos + opLen - 1;
        if (opRefEnd >= effectiveStart && refPos <= end) {
          const ovStart = Math.max(refPos, effectiveStart);
          const ovEnd = Math.min(opRefEnd, end);
          const overlapLen = ovEnd - ovStart + 1;
          deletionCount += overlapLen;
          if (params.showDel) {
            chunks.push('*'.repeat(overlapLen));
          }
          lastEmittedRefPos = Math.max(lastEmittedRefPos, ovEnd);
        }
        refPos += opLen;
      } else if (op === 'S') {
        queryPos += opLen;
      }
    });
  }

  return {
    bases: chunks.join(''),
    deletionCount,
    end,
    insertionCount,
    isAlignedSlice: true,
    isFullGenome: false,
    start,
  };
};
