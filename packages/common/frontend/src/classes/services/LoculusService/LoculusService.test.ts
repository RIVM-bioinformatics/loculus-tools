import 'reflect-metadata';
import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { MetaDataUtil } from '../../../utils/MetaDataUtil';

import { LoculusService } from './LoculusService';

describe('Loculus submission preparation', () => {
  it('removes source accessions and aligns target ids in FASTA and metadata', () => {
    const metaData = MetaDataUtil.parseTsv([
      'accession\taccessionVersion\tSampleID\tcountry\tgroupId',
      'ACC001\tACC001.1\tsample-001\tNetherlands\t313488',
    ].join('\n'));

    const submission = LoculusService.createSubmission('>ACC001.1|legacy-one\nACGTACGT', metaData);

    expect(submission).toEqual({
      fasta: '>sample-001\nACGTACGT',
      groupId: 313488,
      metadata: 'id\tSampleID\tcountry\tgroupId\nsample-001\tsample-001\tNetherlands\t313488',
      sequenceCount: 1,
    });
  });

  it('rejects metadata rows without a matching FASTA sequence', () => {
    const metaData = MetaDataUtil.parseTsv([
      'accessionVersion\tSampleID\tgroupId',
      'ACC001.1\tsample-001\t313488',
      'ACC002.1\tsample-002\t313488',
    ].join('\n'));

    expect(() => LoculusService.createSubmission('>ACC001.1\nACGT', metaData))
      .toThrow('1 metadata record(s) do not match a FASTA sequence.');
  });

  it('rejects FASTA sequences without matching metadata', () => {
    const metaData = MetaDataUtil.parseTsv([
      'accessionVersion\tSampleID\tgroupId',
      'ACC001.1\tsample-001\t313488',
    ].join('\n'));

    expect(() => LoculusService.createSubmission('>UNKNOWN\nACGT', metaData))
      .toThrow('No metadata record matches FASTA sequence "UNKNOWN".');
  });

  it('requires non-empty FASTA and metadata inputs', () => {
    const metaData = MetaDataUtil.parseTsv([
      'accessionVersion\tSampleID\tgroupId',
      'ACC001.1\tsample-001\t313488',
    ].join('\n'));

    expect(() => LoculusService.createSubmission('', metaData))
      .toThrow('The FASTA input is empty.');
    expect(() => LoculusService.createSubmission('>ACC001.1\nACGT', MetaDataUtil.parseTsv('')))
      .toThrow('Empty metadata content provided.');
  });

  it('rejects FASTA records without sequence data', () => {
    const metaData = MetaDataUtil.parseTsv([
      'accessionVersion\tSampleID\tgroupId',
      'ACC001.1\tsample-001\t313488',
    ].join('\n'));

    expect(() => LoculusService.createSubmission('>ACC001.1\n', metaData))
      .toThrow('Every FASTA record must include sequence data.');
  });

  it('requires submission identifiers and group ids but allows blank optional metadata', () => {
    const missingIdentifier = MetaDataUtil.parseTsv([
      'accessionVersion\tSampleID\tgroupId',
      'ACC001.1\t\t313488',
    ].join('\n'));
    const missingGroupId = MetaDataUtil.parseTsv([
      'accessionVersion\tSampleID\tgroupId',
      'ACC001.1\tsample-001\t',
    ].join('\n'));
    const blankOptionalField = MetaDataUtil.parseTsv([
      'accessionVersion\tSampleID\toptionalField\tgroupId',
      'ACC001.1\tsample-001\t\t313488',
    ].join('\n'));

    expect(() => LoculusService.createSubmission('>ACC001.1\nACGT', missingIdentifier))
      .toThrow('Metadata must contain a unique, non-empty id');
    expect(() => LoculusService.createSubmission('>ACC001.1\nACGT', missingGroupId))
      .toThrow('All metadata records must belong to the same group.');
    expect(LoculusService.createSubmission('>ACC001.1\nACGT', blankOptionalField).metadata)
      .toBe('id\tSampleID\toptionalField\tgroupId\nsample-001\tsample-001\t\t313488');
  });

  it('builds the OPEN submission URL for the target organism', () => {
    const url = LoculusService.createSubmissionUrl('https://backend.example/', 'target', 313488);
    const urlObject = new URL(url);

    expect(urlObject.pathname).toBe('/target/submit');
    expect(urlObject.searchParams.get('dataUseTermsType')).toBe('OPEN');
    expect(urlObject.searchParams.get('groupId')).toBe('313488');
  });

  it('builds and parses the Loculus reference genome endpoint response', () => {
    expect(LoculusService.createReferenceGenomeUrl(
      'https://api.example/',
      'measles-curated',
    )).toBe(
      'https://api.example/measles-curated/sample/referenceGenome?downloadAsFile=false',
    );

    const referenceGenome = LoculusService.parseReferenceGenomeResponse({
      genes: [],
      nucleotideSequences: [
        {
          name: 'measles-reference',
          sequence: 'ACGTN',
        },
      ],
    });

    expect(LoculusService.referenceGenomeToFasta(referenceGenome))
      .toBe('>measles-reference\nACGTN\n');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects empty Loculus reference genome responses', () => {
    expect(() => LoculusService.parseReferenceGenomeResponse({
      nucleotideSequences: [],
    })).toThrow('contains no nucleotide sequences');
  });

  it('fetches multi-segment reference genomes as FASTA without app-specific single-sequence limits', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      nucleotideSequences: [
        { name: 'seg-1', sequence: 'ACGT' },
        { name: 'seg-2', sequence: 'TGCA' },
      ],
    }), { status: 200 }));

    const service = new LoculusService();
    const fasta = await service.fetchReferenceGenomeFasta({
      apiUrl: 'https://api.example/',
      sourceOrganism: 'influenza',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example/influenza/sample/referenceGenome?downloadAsFile=false',
      expect.objectContaining({
        headers: { accept: 'application/json' },
      }),
    );
    expect(fasta).toBe('>seg-1\nACGT\n>seg-2\nTGCA\n');
  });

  it('validates return URL, organism, and auth token in submitCombinedSequence', async () => {
    const service = new LoculusService();
    const abortController = new AbortController();

    await expect(service.submitCombinedSequence({
      abortController,
      fasta: '>merged\nACGT\n',
      metadataTsv: 'submissionId\nmerged\n',
      organism: 'measles-curated',
      returnUrl: 'javascript:alert(1)',
    })).rejects.toThrow('The Loculus return URL or organism is invalid.');

    await expect(service.submitCombinedSequence({
      abortController,
      fasta: '>merged\nACGT\n',
      metadataTsv: 'submissionId\nmerged\n',
      organism: 'measles-curated',
      returnUrl: 'https://backend.example/',
    })).rejects.toThrow('You must be authenticated to submit data to Loculus.');
  });
});
