import type { MetadataParseResult } from '@rivm-loculus-tools/common-frontend/models/metadata.models';
import { MetaDataUtil } from '@rivm-loculus-tools/common-frontend/utils/MetaDataUtil';

export type SourceFieldOption = {
  recordIds: string[];
  value: string;
};

export const DEFAULT_METADATA_COLUMNS = [
  'accessionVersion',
  'SampleID',
  'groupId',
  'country',
  'region',
  'host',
  'collectionDate',
];

export const ID_COLUMN_NAMES = new Set([
  'accession',
  'accessionversion',
  'id',
  'sample_id',
  'sampleid',
]);

export const isIdMetadataColumn = (column: string): boolean => ID_COLUMN_NAMES.has(column.toLowerCase());

export const getMetadataColumns = (parsedMetadata: MetadataParseResult | null): string[] => (
  parsedMetadata?.columns && parsedMetadata.columns.length > 0
    ? parsedMetadata.columns
    : DEFAULT_METADATA_COLUMNS
);

export const getDefaultCombinedRecordId = (selectedCount: number): string => (
  `merged_consensus_${selectedCount}_records`
);

export const computeSourceOptionsByColumn = (
  columns: string[],
  selectedIds: string[],
  parsedMetadata: MetadataParseResult | null,
  matchKeyField: null | string,
): Record<string, SourceFieldOption[]> => {
  const result: Record<string, SourceFieldOption[]> = {};

  for (const col of columns) {
    const valueMap = new Map<string, string[]>();
    for (const id of selectedIds) {
      const rec = MetaDataUtil.getRecordForSample(parsedMetadata, id, matchKeyField);
      const val = rec?.[col]?.trim();
      if (!val) {
        continue;
      }
      const existing = valueMap.get(val);
      if (existing) {
        existing.push(id);
      } else {
        valueMap.set(val, [id]);
      }
    }
    result[col] = Array.from(valueMap.entries()).map(([value, recordIds]) => ({
      recordIds,
      value,
    }));
  }

  return result;
};

export const computeDifferingMetadataColumns = (
  columns: string[],
  sourceOptionsByColumn: Record<string, SourceFieldOption[]>,
): string[] => columns.filter((col) => (sourceOptionsByColumn[col]?.length ?? 0) > 1);

export const buildInitialMergedMetadataValues = (
  columns: string[],
  sourceOptionsByColumn: Record<string, SourceFieldOption[]>,
  defaultRecordId: string,
): Record<string, string> => {
  const initial: Record<string, string> = {};

  for (const col of columns) {
    if (isIdMetadataColumn(col)) {
      initial[col] = defaultRecordId;
    } else {
      const options = sourceOptionsByColumn[col] ?? [];
      initial[col] = options.length === 1 ? options[0].value : '';
    }
  }

  return initial;
};

export const buildMergedMetadataFromSourceRecord = (
  columns: string[],
  sourceRecord: Record<string, string> | undefined,
  currentValues: Record<string, string>,
  combinedRecordId: string,
): Record<string, string> => {
  const next: Record<string, string> = { ...currentValues };

  for (const col of columns) {
    if (isIdMetadataColumn(col)) {
      next[col] = currentValues[col] || combinedRecordId;
    } else {
      next[col] = sourceRecord?.[col]?.trim() ?? '';
    }
  }

  return next;
};

export const countUnresolvedDifferingFields = (
  differingColumns: string[],
  mergedValues: Record<string, string>,
): number => differingColumns.filter((col) => !(mergedValues[col]?.trim())).length;
