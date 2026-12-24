import {
  describe,
  expect,
  it,
} from 'vitest';

import type { ConsensusParams } from '../../models/pipeline.models';

import { callReferenceFreeConsensus } from './ReferenceFreeConsensusUtil';

const params: ConsensusParams = {
  callAmbiguous: true,
  callFract: 0.5,
  hetFract: 0.5,
  minDepth: 1,
  mode: 'simple',
  preset: 'map-ont',
  showDel: false,
  showIns: true,
};

const samHeader = '@HD\tVN:1.6\tSO:coordinate\n@SQ\tSN:reference\tLN:6\n';

describe('ReferenceFreeConsensusUtil', () => {
  it('keeps a sole explicit N as N without consulting the reference or uncovered records', () => {
    const sam = `${samHeader}short-record\t0\treference\t3\t60\t3M\t*\t0\t0\tANA\tIII\n`;

    const result = callReferenceFreeConsensus({
      params,
      referenceLength: 6,
      samText: sam,
    });

    expect(result.sequence).toBe('NNANAN');
  });

  it('calls genuine 50/50 A/C mixtures as M only when no N is present', () => {
    const sam = [
      samHeader,
      'a\t0\treference\t1\t60\t1M\t*\t0\t0\tA\tI',
      'c\t0\treference\t1\t60\t1M\t*\t0\t0\tC\tI',
    ].join('\n');

    const result = callReferenceFreeConsensus({
      params,
      referenceLength: 1,
      samText: sam,
    });

    expect(result.sequence).toBe('M');
  });

  it('uses informative A/C/G/T evidence when another observation is N', () => {
    const sam = [
      samHeader,
      'a\t0\treference\t1\t60\t1M\t*\t0\t0\tA\tI',
      'n\t0\treference\t1\t60\t1M\t*\t0\t0\tN\tI',
    ].join('\n');

    const result = callReferenceFreeConsensus({
      params,
      referenceLength: 1,
      samText: sam,
    });

    expect(result.sequence).toBe('A');
  });

  it('returns N when every observed base is N', () => {
    const sam = [
      samHeader,
      'n1\t0\treference\t1\t60\t1M\t*\t0\t0\tN\tI',
      'n2\t0\treference\t1\t60\t1M\t*\t0\t0\tN\tI',
    ].join('\n');

    const result = callReferenceFreeConsensus({
      params,
      referenceLength: 1,
      samText: sam,
    });

    expect(result.sequence).toBe('N');
  });

  it('keeps a long depth-one N run at reference positions 4710-4810', () => {
    const referenceLength = 4810;
    const sequence = `${'A'.repeat(30)}${'N'.repeat(40)}${'A'.repeat(31)}`;
    const sam = `${samHeader}single-record\t0\treference\t4710\t60\t101M\t*\t0\t0\t${sequence}\t${'I'.repeat(sequence.length)}\n`;

    const result = callReferenceFreeConsensus({
      params,
      referenceLength,
      samText: sam,
    });

    expect(result.sequence).toHaveLength(referenceLength);
    expect(result.sequence.slice(4709, 4800)).toBe(`${'A'.repeat(30)}${'N'.repeat(40)}${'A'.repeat(21)}`);
    expect(result.sequence.slice(4739, 4779)).toBe('N'.repeat(40));
  });

  it('returns N for uncovered regions and respects CIGAR gaps and insertions', () => {
    const sam = `${samHeader}record\t0\treference\t1\t60\t2M1I1D2M\t*\t0\t0\tACNGT\tIIIII\n`;

    const result = callReferenceFreeConsensus({
      params: {
        ...params,
        showDel: false,
        showIns: true,
      },
      referenceLength: 6,
      samText: sam,
    });

    expect(result.sequence).toBe('ACNGTN');
  });
});
