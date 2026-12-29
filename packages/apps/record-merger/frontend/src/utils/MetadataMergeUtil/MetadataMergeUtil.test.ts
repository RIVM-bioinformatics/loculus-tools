import { MetaDataUtil } from '@rivm-loculus-tools/common-frontend/utils/MetaDataUtil';
import {
  describe,
  expect,
  it,
} from 'vitest';

import {
  buildInitialMergedMetadataValues,
  buildMergedMetadataFromSourceRecord,
  buildMergedSubmissionPayload,
  computeDifferingMetadataColumns,
  computeSourceOptionsByColumn,
  countUnresolvedDifferingFields,
  evaluateMetadataMergeState,
  getDefaultCombinedRecordId,
  getDerivedMergedValue,
  getMetadataColumns,
  isReadOnlyMetadataColumn,
  resolveSourceSubmissionIds,
} from './MetadataMergeUtil';

const createMockMetadata = () => MetaDataUtil.parseTsv([
  'sampleId\tsubmissionId\taccessionVersion\tGroupID\tcountry\tregion\tcollectionDate\tgenotype',
  'seq_1\tsub_1\tACC.1\t42\tNetherlands\tUtrecht\t2024-03-01\tD8',
  'seq_2\tsub_2\tACC.2\t42\tNetherlands\tNorth Holland\t2024-03-05\tD8',
  'seq_3\tsub_3\tACC.3\t42\tNetherlands\t\t2024-03-01\tD8',
].join('\n'));

describe('MetadataMergeUtil', () => {
  it('groups unique source values per column with record attribution and identifies differing columns', () => {
    const metadata = createMockMetadata();
    const columns = getMetadataColumns(metadata);
    const options = computeSourceOptionsByColumn(
      columns,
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

    expect(columns).not.toContain('accessionVersion');
    expect(columns).not.toContain('genotype');
    expect(columns).toContain('submissionId');
    expect(columns).toContain('groupId');
    expect(columns).not.toContain('GroupID');
    expect(computeDifferingMetadataColumns(columns, options)).toEqual([
      'sampleId',
      'region',
      'collectionDate',
    ]);
  });

  it('pre-fills shared values and default combined ID while leaving differing non-ID fields unresolved', () => {
    const metadata = createMockMetadata();
    const columns = getMetadataColumns(metadata);
    const options = computeSourceOptionsByColumn(
      columns,
      ['seq_1', 'seq_2'],
      metadata,
      'sampleId',
    );
    const sourceIds = resolveSourceSubmissionIds(['seq_1', 'seq_2'], metadata, 'sampleId');
    const defaultId = getDefaultCombinedRecordId(sourceIds);
    const initial = buildInitialMergedMetadataValues(columns, options, sourceIds);

    expect(initial).toEqual({
      collectionDate: '',
      country: 'Netherlands',
      groupId: '42',
      region: '',
      sampleId: '',
      sequencingBarcode: 'merged_sub_1_sub_2',
      submissionId: 'merged_sub_1_sub_2',
    });

    expect(defaultId).toBe('merged_sub_1_sub_2');
    const differing = computeDifferingMetadataColumns(columns, options);
    expect(countUnresolvedDifferingFields(differing, initial)).toBe(3);

    const resolved = {
      ...initial,
      collectionDate: '2024-03-01',
      region: 'Utrecht',
      sampleId: 'seq_1',
    };
    expect(countUnresolvedDifferingFields(differing, resolved)).toBe(0);
  });

  it('applies metadata from a chosen source record while preserving the combined record ID', () => {
    const metadata = createMockMetadata();
    const columns = getMetadataColumns(metadata);
    const sourceRecordIds = ['seq_1', 'seq_2'];
    const sourceIds = resolveSourceSubmissionIds(sourceRecordIds, metadata, 'sampleId');
    const options = computeSourceOptionsByColumn(columns, sourceRecordIds, metadata, 'sampleId');
    const current = {
      collectionDate: '',
      country: 'Netherlands',
      region: '',
      sampleId: 'custom_combined_id',
      submissionId: 'merged_sub_1_sub_2',
    };

    const filled = buildMergedMetadataFromSourceRecord(
      columns,
      metadata.records[1],
      current,
      sourceIds,
      options,
    );

    expect(filled).toEqual({
      collectionDate: '2024-03-05',
      country: 'Netherlands',
      groupId: '42',
      region: 'North Holland',
      sampleId: 'seq_2',
      sequencingBarcode: 'merged_sub_1_sub_2',
      submissionId: 'merged_sub_1_sub_2',
    });
  });

  it('uses the same composite submission ID in FASTA and metadata payloads and drops generated fields', () => {
    const metadata = createMockMetadata();
    const columns = getMetadataColumns(metadata);
    const sourceIds = ['123e4567-e89b-12d3-a456-426614174000', 'sample/second'];
    const initial = buildInitialMergedMetadataValues(
      columns,
      computeSourceOptionsByColumn(columns, sourceIds, metadata, 'sampleId'),
      sourceIds,
    );
    const payload = buildMergedSubmissionPayload({
      columns,
      mergedValues: {
        ...initial,
        country: 'Netherlands',
        groupId: '42',
      },
      sequence: 'ACGT',
      sourceIds,
    });

    expect(payload.submissionId).toBe('merged_123e4567-e89b-12d3-a456-426614174000_sample_second');
    expect(payload.fasta).toBe(`>${payload.submissionId}\nACGT\n`);
    expect(payload.metadataTsv.split('\n')[0]).toContain('submissionId');
    expect(payload.metadataTsv.split('\n')[0]).not.toContain('accessionVersion');
    expect(payload.metadataTsv.split('\n')[0]).not.toContain('genotype');
    expect(payload.metadataTsv.split('\n')[1].split('\t')[0]).toBe(payload.submissionId);
  });

  it('honors per-column mergedSourceIds policy settings instead of hardcoding submissionId formatting', () => {
    const value = getDerivedMergedValue(
      'sequencingBarcode',
      ['bc 1', 'bc/2'],
      undefined,
      {
        pattern: 'barcodes:{sourceIds}',
        sourceIdSeparator: ';',
        strategy: 'mergedSourceIds',
      },
    );

    expect(value).toBe('barcodes:bc_1;bc_2');
  });

  it('surfaces conflicting read-only sharedSourceValue derived fields (groupId) as unresolved', () => {
    const conflictingMetadata = MetaDataUtil.parseTsv([
      'sampleId\tsubmissionId\tgroupId\tcountry',
      'seq_1\tsub_1\t42\tNetherlands',
      'seq_2\tsub_2\t99\tNetherlands',
    ].join('\n'));
    const columns = getMetadataColumns(conflictingMetadata);
    const options = computeSourceOptionsByColumn(
      columns,
      ['seq_1', 'seq_2'],
      conflictingMetadata,
      'sampleId',
    );
    const sourceIds = resolveSourceSubmissionIds(['seq_1', 'seq_2'], conflictingMetadata, 'sampleId');
    const initial = buildInitialMergedMetadataValues(columns, options, sourceIds);

    const summary = evaluateMetadataMergeState({
      matchKeyField: 'sampleId',
      mergedValues: initial,
      parsedMetadata: conflictingMetadata,
      selectedIds: ['seq_1', 'seq_2'],
    });

    expect(initial.groupId).toBe('');
    expect(summary.differingColumns).toContain('groupId');
    expect(summary.differingColumns).not.toContain('submissionId');
    expect(summary.unresolvedReadOnlyColumns).toEqual(['groupId']);
    expect(summary.unresolvedCount).toBe(2); // groupId + sampleId
  });

  it('preserves user edits on editable derived columns when applying a source record', () => {
    const metadata = createMockMetadata();
    const columns = getMetadataColumns(metadata);
    const sourceRecordIds = ['seq_1', 'seq_2'];
    const sourceIds = resolveSourceSubmissionIds(sourceRecordIds, metadata, 'sampleId');
    const options = computeSourceOptionsByColumn(columns, sourceRecordIds, metadata, 'sampleId');

    expect(isReadOnlyMetadataColumn('submissionId')).toBe(true);
    expect(isReadOnlyMetadataColumn('groupId')).toBe(true);
    expect(isReadOnlyMetadataColumn('sequencingBarcode')).toBe(false);

    const filled = buildMergedMetadataFromSourceRecord(
      columns,
      metadata.records[1],
      {
        sequencingBarcode: 'custom_barcode_123',
        submissionId: 'tampered_id',
      },
      sourceIds,
      options,
    );

    expect(filled.sequencingBarcode).toBe('custom_barcode_123');
    expect(filled.submissionId).toBe('merged_sub_1_sub_2');
    expect(filled.groupId).toBe('42');
  });
});
