import type { MetadataParseResult } from '@rivm-loculus-tools/common-frontend/models/metadata.models';
import { MetaDataUtil } from '@rivm-loculus-tools/common-frontend/utils/MetaDataUtil';

// eslint-disable-next-line import-x/extensions
import metadataFieldPolicy from '../../config/metadata-field-policy.json';

export type DerivedFieldPolicy = {
  addIfMissing?: boolean;
  pattern?: string;
  readOnly?: boolean;
  required?: boolean;
  sourceIdField?: string;
  sourceIdSeparator?: string;
  strategy: 'mergedSourceIds' | 'sharedSourceValue';
};

export type MergedSubmissionPayload = {
  fasta: string;
  metadataTsv: string;
  submissionId: string;
};

export type MetadataFieldPolicy = {
  derived: Record<string, DerivedFieldPolicy>;
  drop: {
    columns: string[];
    patterns: string[];
  };
};

export type MetadataMergeResolutionSummary = {
  columns: string[];
  differingColumns: string[];
  sourceOptionsByColumn: Record<string, SourceFieldOption[]>;
  unresolvedColumns: string[];
  unresolvedCount: number;
  unresolvedReadOnlyColumns: string[];
};

export type SourceFieldOption = {
  recordIds: string[];
  value: string;
};

export const DEFAULT_METADATA_COLUMNS = [
  'submissionId',
  'SampleID',
  'groupId',
  'country',
  'region',
  'host',
  'collectionDate',
];

export const ID_COLUMN_NAMES = new Set([
  'submissionid',
]);

export const isIdMetadataColumn = (column: string): boolean => ID_COLUMN_NAMES.has(column.toLowerCase());

const normalizedColumnName = (column: string): string => column.replace(/[^a-z0-9]/gi, '').toLowerCase();
const policy = metadataFieldPolicy as MetadataFieldPolicy;
const droppedColumnNames = new Set(policy.drop.columns.map(normalizedColumnName));

const matchesPattern = (value: string, pattern: string): boolean => {
  const normalizedPattern = pattern.toLowerCase().replace(/[^a-z0-9*]/g, '').replace(/\*/g, '.*');
  return new RegExp(`^${normalizedPattern}$`).test(value);
};

export const isDroppedMetadataColumn = (column: string): boolean => {
  const normalized = normalizedColumnName(column);
  return droppedColumnNames.has(normalized) ||
    policy.drop.patterns.some((pattern) => matchesPattern(normalized, pattern));
};

export const getDerivedFieldPolicy = (column: string): DerivedFieldPolicy | undefined => {
  const normalized = normalizedColumnName(column);
  const entry = Object.entries(policy.derived).find(
    ([name]) => normalizedColumnName(name) === normalized,
  );
  return entry?.[1];
};

export const isDerivedMetadataColumn = (column: string): boolean => Boolean(getDerivedFieldPolicy(column));

export const isReadOnlyMetadataColumn = (column: string): boolean => Boolean(
  getDerivedFieldPolicy(column)?.readOnly,
);

export const getMetadataColumns = (parsedMetadata: MetadataParseResult | null): string[] => {
  const sourceColumns = parsedMetadata?.columns && parsedMetadata.columns.length > 0
    ? parsedMetadata.columns
    : DEFAULT_METADATA_COLUMNS;
  const sourceNames = new Set(sourceColumns.map(normalizedColumnName));
  const derivedColumns = Object.entries(policy.derived)
    .filter(([column, derivedPolicy]) => (
      derivedPolicy.addIfMissing ||
      sourceNames.has(normalizedColumnName(column))
    ))
    .map(([column]) => column);
  const derivedNames = new Set(derivedColumns.map(normalizedColumnName));
  const editableColumns = sourceColumns.filter((column) => (
    !isDroppedMetadataColumn(column) &&
    !derivedNames.has(normalizedColumnName(column))
  ));

  return [...derivedColumns, ...editableColumns];
};

export const getMetadataRecordValue = (
  record: Record<string, string> | undefined,
  column: string,
): string => {
  if (!record) {
    return '';
  }
  const normalized = normalizedColumnName(column);
  const matchingEntry = Object.entries(record).find(
    ([key]) => normalizedColumnName(key) === normalized,
  );
  return matchingEntry?.[1]?.trim() ?? '';
};

export const sanitizeTsvCell = (value: string): string => value.replace(/[\t\r\n]+/g, ' ').trim();

export const resolveSourceIdsForColumn = (
  selectedIds: string[],
  parsedMetadata: MetadataParseResult | null,
  matchKeyField: null | string,
  column: string,
): string[] => {
  const sourceIdField = getDerivedFieldPolicy(column)?.sourceIdField ?? 'submissionId';
  return selectedIds.map((id) => {
    const record = MetaDataUtil.getRecordForSample(parsedMetadata, id, matchKeyField);
    return getMetadataRecordValue(record, sourceIdField) || id;
  });
};

export const resolveSourceSubmissionIds = (
  selectedIds: string[],
  parsedMetadata: MetadataParseResult | null,
  matchKeyField: null | string,
): string[] => resolveSourceIdsForColumn(selectedIds, parsedMetadata, matchKeyField, 'submissionId');

const sanitizeSubmissionIdPart = (sourceId: string): string => (
  sourceId.trim().replace(/[\s/\\|:]+/g, '_')
);

export const formatMergedSourceIds = (
  sourceIds: string[],
  derivedPolicy?: DerivedFieldPolicy,
): string => {
  const separator = derivedPolicy?.sourceIdSeparator ?? '_';
  const joinedSourceIds = sourceIds.map(sanitizeSubmissionIdPart).filter(Boolean).join(separator);
  const pattern = derivedPolicy?.pattern ?? 'merged_{sourceIds}';
  return pattern.replace('{sourceIds}', joinedSourceIds || 'record');
};

export const getDefaultCombinedRecordId = (sourceIds: string[]): string => (
  formatMergedSourceIds(sourceIds, getDerivedFieldPolicy('submissionId'))
);

export const getDerivedMergedValue = (
  column: string,
  sourceIds: string[],
  sourceOptions: SourceFieldOption[] | undefined,
  policyOverride?: DerivedFieldPolicy,
): string => {
  const derivedPolicy = policyOverride ?? getDerivedFieldPolicy(column);
  if (!derivedPolicy) {
    return '';
  }
  if (derivedPolicy.strategy === 'mergedSourceIds') {
    return formatMergedSourceIds(sourceIds, derivedPolicy);
  }
  return sourceOptions?.length === 1 ? sourceOptions[0].value : '';
};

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
      const val = getMetadataRecordValue(rec, col);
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
): string[] => columns.filter((col) => (
  getDerivedFieldPolicy(col)?.strategy !== 'mergedSourceIds' &&
  (sourceOptionsByColumn[col]?.length ?? 0) > 1
));

export const buildInitialMergedMetadataValues = (
  columns: string[],
  sourceOptionsByColumn: Record<string, SourceFieldOption[]>,
  sourceIds: string[],
  sourceIdsByColumn?: Record<string, string[]>,
): Record<string, string> => {
  const initial: Record<string, string> = {};

  for (const col of columns) {
    if (isDerivedMetadataColumn(col)) {
      initial[col] = getDerivedMergedValue(
        col,
        sourceIdsByColumn?.[col] ?? sourceIds,
        sourceOptionsByColumn[col],
      );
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
  sourceIds: string[],
  sourceOptionsByColumn: Record<string, SourceFieldOption[]>,
  sourceIdsByColumn?: Record<string, string[]>,
): Record<string, string> => {
  const next: Record<string, string> = { ...currentValues };

  for (const col of columns) {
    if (isReadOnlyMetadataColumn(col)) {
      next[col] = getDerivedMergedValue(
        col,
        sourceIdsByColumn?.[col] ?? sourceIds,
        sourceOptionsByColumn[col],
      );
    } else if (isDerivedMetadataColumn(col)) {
      const existing = currentValues[col]?.trim();
      next[col] = existing || getDerivedMergedValue(
        col,
        sourceIdsByColumn?.[col] ?? sourceIds,
        sourceOptionsByColumn[col],
      );
    } else {
      next[col] = getMetadataRecordValue(sourceRecord, col);
    }
  }

  return next;
};

export const countUnresolvedDifferingFields = (
  differingColumns: string[],
  mergedValues: Record<string, string>,
): number => differingColumns.filter((col) => !(mergedValues[col]?.trim())).length;

export const evaluateMetadataMergeState = (options: {
  matchKeyField: null | string;
  mergedValues: Record<string, string>;
  parsedMetadata: MetadataParseResult | null;
  selectedIds: string[];
}): MetadataMergeResolutionSummary => {
  const {
    matchKeyField,
    mergedValues,
    parsedMetadata,
    selectedIds,
  } = options;
  const columns = getMetadataColumns(parsedMetadata);
  const sourceOptionsByColumn = computeSourceOptionsByColumn(
    columns,
    selectedIds,
    parsedMetadata,
    matchKeyField,
  );
  const differingColumns = computeDifferingMetadataColumns(columns, sourceOptionsByColumn);
  const unresolvedColumns = differingColumns.filter((col) => !(mergedValues[col]?.trim()));
  const unresolvedReadOnlyColumns = unresolvedColumns.filter(isReadOnlyMetadataColumn);

  return {
    columns,
    differingColumns,
    sourceOptionsByColumn,
    unresolvedColumns,
    unresolvedCount: unresolvedColumns.length,
    unresolvedReadOnlyColumns,
  };
};

export const buildMergedSubmissionPayload = (options: {
  columns: string[];
  mergedValues: Record<string, string>;
  sequence: string;
  sourceIds: string[];
}): MergedSubmissionPayload => {
  const {
    columns,
    mergedValues,
    sequence,
    sourceIds,
  } = options;
  const submissionId = getDefaultCombinedRecordId(sourceIds);
  const outputValues = { ...mergedValues };
  const submissionIdColumn = columns.find(isIdMetadataColumn) ?? 'submissionId';
  outputValues[submissionIdColumn] = submissionId;

  const metadataTsv = `${[
    columns.join('\t'),
    columns.map((column) => sanitizeTsvCell(outputValues[column] ?? '')).join('\t'),
  ].join('\n')}\n`;

  return {
    fasta: `>${submissionId}\n${sequence}\n`,
    metadataTsv,
    submissionId,
  };
};
