import type {
  ConsensusResult,
  ConsensusSamAlignment,
  GenomeLocus,
} from '../../models/pipeline.models';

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

export const IUPAC_AMBIGUITY_DESCRIPTIONS: Record<string, string> = {
  B: 'C / G / T',
  D: 'A / G / T',
  H: 'A / C / T',
  K: 'G / T',
  M: 'A / C',
  R: 'A / G',
  S: 'G / C',
  V: 'A / C / G',
  W: 'A / T',
  Y: 'C / T',
};

const CIGAR_OP_PATTERN = /(\d+)([MIDNSHP=X])/g;
const SAM_UNMAPPED_FLAG = 0x4;
const SAM_SECONDARY_FLAG = 0x100;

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
export const parseConsensusSamAlignments = (samText: string): ConsensusSamAlignment[] => {
  const alignments: ConsensusSamAlignment[] = [];

  for (const rawLine of samText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('@')) {
      continue;
    }

    const fields = line.split('\t');
    if (fields.length < 10) {
      continue;
    }

    const flag = Number.parseInt(fields[1], 10);
    const refStart = Number.parseInt(fields[3], 10);
    const cigar = fields[5];
    const seq = fields[9];

    if (
      Number.isNaN(flag) ||
      Number.isNaN(refStart) ||
      refStart < 1 ||
      (flag & SAM_UNMAPPED_FLAG) !== 0 ||
      (flag & SAM_SECONDARY_FLAG) !== 0 ||
      !cigar ||
      cigar === '*' ||
      !seq ||
      seq === '*'
    ) {
      continue;
    }

    alignments.push({
      cigar,
      flag,
      refStart,
      seq,
    });
  }

  return alignments.sort((a, b) => a.refStart - b.refStart);
};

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

    CIGAR_OP_PATTERN.lastIndex = 0;
    let match = CIGAR_OP_PATTERN.exec(alignment.cigar);

    while (match !== null) {
      const opLen = Number.parseInt(match[1], 10);
      const op = match[2];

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

      match = CIGAR_OP_PATTERN.exec(alignment.cigar);
    }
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
