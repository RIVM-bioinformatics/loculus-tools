import {
  describe,
  expect,
  it,
} from 'vitest';

import { FastaUtil } from './FastaUtil';

describe('FastaUtil.parseFasta', () => {
  it.each([
    ['', 'The FASTA input is empty.'],
    [' \n\t', 'The FASTA input is empty.'],
    ['>   \nACGT', 'Every FASTA record needs a non-empty header.'],
    ['ACGT', 'FASTA sequence data appeared before its first header.'],
  ])('returns a validation error for malformed input %j', (input, error) => {
    expect(FastaUtil.parseFasta(input)).toMatchObject({
      error,
      expectedLength: 0,
      isAligned: false,
      sequences: [],
    });
  });

  it('normalizes multiline sequences and reports records with a different length', () => {
    expect(FastaUtil.parseFasta(
      '>sample:one|accession description\r\n \r\n ac gt \r\nTT\r\n>second\taccession\nn',
    )).toEqual({
      expectedLength: 6,
      invalidSequences: [{ id: 'second', length: 1 }],
      isAligned: false,
      sequences: [
        {
          accessionVersion: 'sample_one',
          header: 'sample:one|accession description',
          id: 'sample_one',
          length: 6,
          sequence: 'ACGTTT',
        },
        {
          accessionVersion: 'second',
          header: 'second\taccession',
          id: 'second',
          length: 1,
          sequence: 'N',
        },
      ],
    });
  });

  it('retains empty records and marks equally sized sequences as aligned', () => {
    expect(FastaUtil.parseFasta('>empty\n>one\nA\n>two\nT')).toEqual({
      expectedLength: 0,
      invalidSequences: [
        { id: 'one', length: 1 },
        { id: 'two', length: 1 },
      ],
      isAligned: false,
      sequences: [
        {
          accessionVersion: 'empty',
          header: 'empty',
          id: 'empty',
          length: 0,
          sequence: '',
        },
        {
          accessionVersion: 'one',
          header: 'one',
          id: 'one',
          length: 1,
          sequence: 'A',
        },
        {
          accessionVersion: 'two',
          header: 'two',
          id: 'two',
          length: 1,
          sequence: 'T',
        },
      ],
    });
    expect(FastaUtil.parseFasta('>one\nA\n>two\nT')).toMatchObject({
      expectedLength: 1,
      isAligned: true,
      sequences: [{ id: 'one' }, { id: 'two' }],
    });
  });
});

describe('FastaUtil.stripFastaHeaders', () => {
  it('keeps only safe identifiers and leaves sequence lines unchanged', () => {
    expect(FastaUtil.stripFastaHeaders(
      '>sample:one|accession description\nACGT\n>second\tversion\n NN \n >indented header',
    )).toBe('>sample_one\nACGT\n>second\n NN \n >indented header');
  });
});
