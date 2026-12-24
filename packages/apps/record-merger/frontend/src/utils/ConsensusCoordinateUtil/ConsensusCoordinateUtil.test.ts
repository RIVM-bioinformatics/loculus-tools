import {
  describe,
  expect,
  it,
} from 'vitest';

import type { ConsensusResult } from '../../models/pipeline.models';

import {
  computeBaseCounts,
  extractConsensusForLocus,
  parseConsensusSamAlignments,
} from './ConsensusCoordinateUtil';

const createConsensusResult = (overrides: Partial<ConsensusResult> = {}): ConsensusResult => ({
  consensusAlignments: [],
  consensusBaiBlobUrl: null,
  consensusBamBlobUrl: null,
  consensusFasta: '>merged\nACGTACGTAC\n',
  consensusHeader: 'merged',
  consensusSequence: 'ACGTACGTAC',
  executionTimeMs: 12,
  params: {
    callAmbiguous: true,
    callFract: 0.5,
    hetFract: 0.5,
    minDepth: 1,
    mode: 'simple',
    preset: 'asm5',
    showDel: false,
    showIns: true,
  },
  referenceId: 'MN908947.3',
  selectedIds: ['seq1', 'seq2'],
  selectedSubmissionIds: ['submission-1', 'submission-2'],
  ...overrides,
});

describe('ConsensusCoordinateUtil', () => {
  it('parses primary and supplementary SAM alignments while ignoring headers, unmapped, and secondary records', () => {
    const sam = [
      '@HD\tVN:1.6',
      '@SQ\tSN:MN908947.3\tLN:100',
      'cons\t256\tMN908947.3\t10\t0\t5M\t*\t0\t0\tAAAAA\t*',
      'cons\t4\t*\t0\t0\t*\t*\t0\t0\tTTTTT\t*',
      'cons\t2048\tMN908947.3\t50\t60\t4M\t*\t0\t0\tGGGG\t*',
      'cons\t0\tMN908947.3\t10\t60\t6M\t*\t0\t0\tACGTAC\t*',
    ].join('\n');

    const alignments = parseConsensusSamAlignments(sam);

    expect(alignments).toEqual([
      { cigar: '6M', flag: 0, refStart: 10, seq: 'ACGTAC' },
      { cigar: '4M', flag: 2048, refStart: 50, seq: 'GGGG' },
    ]);
  });

  it('extracts CIGAR-mapped bases including insertions, deletions, and soft clips for a zoomed window', () => {
    // Soft-clip 2 bp ('NN'), 4M at ref 5..8 ('ACGT'), 2I at ref 9 ('TT'), 2D at ref 9..10, 4M at ref 11..14 ('GGCC')
    const alignments = [
      {
        cigar: '2S4M2I2D4M',
        flag: 0,
        refStart: 5,
        seq: 'NNACGTTTGGCC',
      },
    ];
    const baseResult = createConsensusResult({
      consensusAlignments: alignments,
      consensusSequence: 'NNACGTTTGGCC',
    });

    const withoutDel = extractConsensusForLocus(
      baseResult,
      { chr: 'MN908947.3', end: 13, start: 6 },
      30,
    );
    expect(withoutDel).toEqual({
      bases: 'CGTTTGGC',
      deletionCount: 2,
      end: 13,
      insertionCount: 2,
      isAlignedSlice: true,
      isFullGenome: false,
      start: 6,
    });

    const withDel = extractConsensusForLocus(
      createConsensusResult({
        consensusAlignments: alignments,
        consensusSequence: 'NNACGTTT**GGCC',
        params: { ...baseResult.params, showDel: true },
      }),
      { chr: 'MN908947.3', end: 13, start: 6 },
      30,
    );
    expect(withDel.bases).toBe('CGTTT**GGC');
    expect(withDel.deletionCount).toBe(2);
    expect(withDel.insertionCount).toBe(2);
  });

  it('returns the full consensus sequence for full-genome loci and falls back cleanly when unaligned', () => {
    const result = createConsensusResult({
      consensusSequence: 'AACCTTGGNN',
    });

    const full = extractConsensusForLocus(
      result,
      { chr: 'MN908947.3', end: 10, start: 1 },
      10,
    );
    expect(full.isFullGenome).toBe(true);
    expect(full.bases).toBe('AACCTTGGNN');

    const fallbackSlice = extractConsensusForLocus(
      result,
      { chr: 'MN908947.3', end: 6, start: 3 },
      10,
    );
    expect(fallbackSlice.isAlignedSlice).toBe(false);
    expect(fallbackSlice.bases).toBe('CCTT');
  });

  it('computes nucleotide, IUPAC ambiguity, N, and deletion base counts', () => {
    expect(computeBaseCounts('AaCcGgTtUuRrYySsWwKkMmBbDdHhVvNn*')).toEqual({
      a: 2,
      c: 2,
      g: 2,
      iupac: 20,
      n: 2,
      other: 1,
      t: 4,
    });
  });
});
