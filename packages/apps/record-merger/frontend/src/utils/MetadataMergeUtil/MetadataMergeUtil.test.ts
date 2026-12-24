import { MetaDataUtil } from '@rivm-loculus-tools/common-frontend/utils/MetaDataUtil';
import {
  describe,
  expect,
  it,
} from 'vitest';

import {
  buildInitialMergedMetadataValues,
  buildMergedMetadataFromSourceRecord,
  computeDifferingMetadataColumns,
  computeSourceOptionsByColumn,
  countUnresolvedDifferingFields,
  getDefaultCombinedRecordId,
} from './MetadataMergeUtil';

const createMockMetadata = () => MetaDataUtil.parseTsv([
  'sampleId\tcountry\tregion\tcollectionDate',
  'seq_1\tNetherlands\tUtrecht\t2024-03-01',
  'seq_2\tNetherlands\tNorth Holland\t2024-03-05',
  'seq_3\tNetherlands\t\t2024-03-01',
].join('\n'));

describe('MetadataMergeUtil', () => {
  it('groups unique source values per column with record attribution and identifies differing columns', () => {
    const metadata = createMockMetadata();
    const options = computeSourceOptionsByColumn(
      metadata.columns,
      ['seq_1', 'seq_2', 'seq_3'],
      metadata,
      'sampleId',
    );

    expect(options.country).toEqual([
      { recordIds: ['seq_1', 'seq_2', 'seq_3'], value: 'Netherlands' },
    ]);
    expect(options.collectionDate).toEqual([
      { recordIds: ['seq_1', 'seq_3'], value: '2024-03-01' },
      { recordIds: ['seq_2'], value: '2024-03-05' },
    ]);
    expect(options.region).toEqual([
      { recordIds: ['seq_1'], value: 'Utrecht' },
      { recordIds: ['seq_2'], value: 'North Holland' },
    ]);

    expect(computeDifferingMetadataColumns(metadata.columns, options)).toEqual([
      'sampleId',
      'region',
      'collectionDate',
    ]);
  });

  it('pre-fills shared values and default combined ID while leaving differing non-ID fields unresolved', () => {
    const metadata = createMockMetadata();
    const options = computeSourceOptionsByColumn(
      metadata.columns,
      ['seq_1', 'seq_2'],
      metadata,
      'sampleId',
    );
    const defaultId = getDefaultCombinedRecordId(2);
    const initial = buildInitialMergedMetadataValues(metadata.columns, options, defaultId);

    expect(initial).toEqual({
      collectionDate: '',
      country: 'Netherlands',
      region: '',
      sampleId: 'merged_consensus_2_records',
    });

    const differing = computeDifferingMetadataColumns(metadata.columns, options);
    expect(countUnresolvedDifferingFields(differing, initial)).toBe(2);

    const resolved = { ...initial, collectionDate: '2024-03-01', region: 'Utrecht' };
    expect(countUnresolvedDifferingFields(differing, resolved)).toBe(0);
  });

  it('applies metadata from a chosen source record while preserving the combined record ID', () => {
    const metadata = createMockMetadata();
    const current = {
      collectionDate: '',
      country: 'Netherlands',
      region: '',
      sampleId: 'custom_combined_id',
    };

    const filled = buildMergedMetadataFromSourceRecord(
      metadata.columns,
      metadata.records[1],
      current,
      'custom_combined_id',
    );

    expect(filled).toEqual({
      collectionDate: '2024-03-05',
      country: 'Netherlands',
      region: 'North Holland',
      sampleId: 'custom_combined_id',
    });
  });
});
