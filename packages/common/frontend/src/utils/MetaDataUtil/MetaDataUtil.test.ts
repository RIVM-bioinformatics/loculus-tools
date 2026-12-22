import {
  describe,
  expect,
  it,
} from 'vitest';

import type { MetadataRecord } from '../../models/metadata.models';

import { MetaDataUtil } from './MetaDataUtil';

describe('MetaDataUtil.parseTsv', () => {
  it.each([
    ['', 'Empty metadata content provided.'],
    ['id\tgroupId', 'Metadata file must contain at least a header row and one data row.'],
  ])('returns a validation error for %j', (content, error) => {
    expect(MetaDataUtil.parseTsv(content)).toMatchObject({
      columns: [],
      error,
      records: [],
      recordsByAccession: {},
      recordsByColumn: {},
      recordsBySampleId: {},
    });
  });

  it('parses quoted tabular fields and builds lookup indexes', () => {
    const metadata = MetaDataUtil.parseTsv(
      '"displayName"\tgroupId\tid\tcountry\n"Sample A"\tgroup-1\tid-a\tCanada\n\nSample B\tgroup-2\tid-b\t',
    );

    expect(metadata.columns).toEqual(['displayName', 'groupId', 'id', 'country']);
    expect(metadata.records).toEqual([
      { country: 'Canada', displayName: 'Sample A', groupId: 'group-1', id: 'id-a' },
      { country: '', displayName: 'Sample B', groupId: 'group-2', id: 'id-b' },
    ]);
    expect(metadata.recordsByColumn.displayName?.['Sample A']).toBe(metadata.records[0]);
    expect(metadata.recordsByColumn.country?.['Canada']).toBe(metadata.records[0]);
    expect(metadata.recordsByColumn.country?.['']).toBeUndefined();
    expect(metadata.recordsByAccession['Sample A']).toBe(metadata.records[0]);
    expect(metadata.recordsBySampleId['id-a']).toBe(metadata.records[0]);
  });

  it('uses comma-delimited columns when the header has no tabs', () => {
    const metadata = MetaDataUtil.parseTsv('"id","groupId"\r\nsample-1,group-1');

    expect(metadata.columns).toEqual(['id', 'groupId']);
    expect(metadata.records).toEqual([{ groupId: 'group-1', id: 'sample-1' }]);
    expect(metadata.recordsByAccession['sample-1']).toBe(metadata.records[0]);
    expect(metadata.recordsBySampleId['sample-1']).toBe(metadata.records[0]);
  });
});

describe('MetaDataUtil.findBestMatchingColumn', () => {
  const record: MetadataRecord = { id: 'a' };

  it('selects the column with the most matching FASTA identifiers', () => {
    const result = MetaDataUtil.findBestMatchingColumn(
      ['displayName', 'id'],
      { displayName: { a: record }, id: { a: record, b: record } },
      ['a', 'b', 'missing'],
    );

    expect(result).toEqual({
      bestColumn: 'id',
      matchCounts: { displayName: 1, id: 2 },
    });
  });

  it('breaks matching ties by identifier priority and falls back when no IDs match', () => {
    expect(MetaDataUtil.findBestMatchingColumn(
      ['accessionVersion', 'displayName'],
      { accessionVersion: { a: record }, displayName: { a: record } },
      ['a'],
    ).bestColumn).toBe('displayName');
    expect(MetaDataUtil.findBestMatchingColumn(
      ['displayName', 'accessionVersion'],
      { accessionVersion: { a: record }, displayName: { a: record } },
      ['a'],
    ).bestColumn).toBe('displayName');

    expect(MetaDataUtil.findBestMatchingColumn(
      ['strain', 'SampleID', 'custom'],
      {},
      ['missing'],
    ).bestColumn).toBe('SampleID');
    expect(MetaDataUtil.findBestMatchingColumn(
      ['strain', 'SampleID'],
      { ['SampleID']: { other: record }, strain: { other: record } },
      ['missing'],
    ).bestColumn).toBe('SampleID');
    expect(MetaDataUtil.findBestMatchingColumn(['custom', 'other'], {}, ['missing']).bestColumn).toBe('custom');
    expect(MetaDataUtil.findBestMatchingColumn([], {}, ['a'])).toEqual({
      bestColumn: null,
      matchCounts: {},
    });
    expect(MetaDataUtil.findBestMatchingColumn(['id'], { id: { a: record } }, [])).toEqual({
      bestColumn: null,
      matchCounts: {},
    });
  });
});

describe('MetaDataUtil.getGroupId', () => {
  it('returns the first group ID, or an empty string when unavailable', () => {
    expect(MetaDataUtil.getGroupId(MetaDataUtil.parseTsv('groupId\tid\ngroup-1\ta\ngroup-2\tb'))).toBe('group-1');
    expect(MetaDataUtil.getGroupId(MetaDataUtil.parseTsv('id\na'))).toBe('');
    expect(MetaDataUtil.getGroupId({
      columns: ['groupId'],
      records: [],
      recordsByAccession: {},
      recordsByColumn: { groupId: {} },
      recordsBySampleId: {},
    })).toBe('');
  });
});

describe('MetaDataUtil.getHighlightedIds', () => {
  it('matches case-insensitively, uses the selected record ID, and removes duplicates', () => {
    const records: MetadataRecord[] = [
      { country: 'Canada', displayName: 'Beta sample' },
      { country: 'South Africa', customId: 'sample-2' },
      { country: 'France' },
    ];

    expect(MetaDataUtil.getHighlightedIds(
      ' beta ',
      ['Beta', 'Other', 'Beta'],
      records,
      'customId',
    )).toEqual(['Beta', 'Beta sample']);
    expect(MetaDataUtil.getHighlightedIds('south', [], records, 'customId')).toEqual(['sample-2']);
    expect(MetaDataUtil.getHighlightedIds(' ', ['Beta'], records)).toEqual([]);
    expect(MetaDataUtil.getHighlightedIds('missing', [], records)).toEqual([]);
  });
});

describe('MetaDataUtil.getMatchCounts', () => {
  it('counts matching IDs and ignores absent columns and empty inputs', () => {
    const record: MetadataRecord = { id: 'a' };

    expect(MetaDataUtil.getMatchCounts(
      ['displayName', 'id', 'missing'],
      { displayName: { a: record, b: record }, id: { b: record } },
      ['a', 'b', 'missing'],
    )).toEqual({ displayName: 2, id: 1 });
    expect(MetaDataUtil.getMatchCounts(['id'], { id: { a: record } }, [])).toEqual({});
  });
});

describe('MetaDataUtil.getRecordForSample', () => {
  it('checks the requested field before display name, accession, sample ID, and broad indexes', () => {
    const prioritized = MetaDataUtil.parseTsv(
      'displayName\taccessionVersion\taccession\tsampleId\tcustom\nalpha\tbeta\tgamma\tdelta\tepsilon',
    );

    expect(MetaDataUtil.getRecordForSample(prioritized, 'epsilon', 'custom')).toBe(prioritized.records[0]);
    expect(MetaDataUtil.getRecordForSample(prioritized, 'alpha', 'custom')).toBe(prioritized.records[0]);
    expect(MetaDataUtil.getRecordForSample(prioritized, 'alpha')).toBe(prioritized.records[0]);
    expect(MetaDataUtil.getRecordForSample(prioritized, 'beta')).toBe(prioritized.records[0]);
    expect(MetaDataUtil.getRecordForSample(prioritized, 'gamma')).toBe(prioritized.records[0]);
    expect(MetaDataUtil.getRecordForSample(prioritized, 'delta')).toBe(prioritized.records[0]);

    const broadLookup = MetaDataUtil.parseTsv('other\neta');
    expect(MetaDataUtil.getRecordForSample(broadLookup, 'eta')).toBe(broadLookup.records[0]);
    const accessionLookup = MetaDataUtil.parseTsv('accession\nrho');
    expect(MetaDataUtil.getRecordForSample(accessionLookup, 'rho')).toBe(accessionLookup.records[0]);
    expect(MetaDataUtil.getRecordForSample(broadLookup, '')).toBeUndefined();
    expect(MetaDataUtil.getRecordForSample(null, 'eta')).toBeUndefined();
    expect(MetaDataUtil.getRecordForSample(broadLookup, 'missing')).toBeUndefined();
  });
});
