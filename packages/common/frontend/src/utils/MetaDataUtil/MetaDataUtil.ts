import type {
  MetadataParseResult,
  MetadataRecord,
} from '../../models/metadata.models';

const PRIORITIZED_COLUMN_NAMES = [
  'displayname',
  'accessionversion',
  'accession',
  'sampleid',
  'sample_id',
  'id',
  'strain',
  'isolate',
  'submissionid',
  'name',
];

const isHigherPriorityColumn = (candidate: string, current: string): boolean => {
  const candidatePriority = PRIORITIZED_COLUMN_NAMES.indexOf(candidate.toLowerCase());
  const currentPriority = PRIORITIZED_COLUMN_NAMES.indexOf(current.toLowerCase());
  return candidatePriority !== -1 && (currentPriority === -1 || candidatePriority < currentPriority);
};

const getFallbackColumn = (columns: string[]): null | string => {
  for (const priority of PRIORITIZED_COLUMN_NAMES) {
    const column = columns.find((candidate) => candidate.toLowerCase() === priority);
    if (column) {
      return column;
    }
  }
  return columns[0] ?? null;
};

const findMostMatchingColumn = (
  columns: string[],
  recordsByColumn: Record<string, Record<string, MetadataRecord>>,
  matchCounts: Record<string, number>,
): null | string => {
  let bestColumn: null | string = null;
  let maxMatches = -1;

  for (const column of columns) {
    if (!recordsByColumn[column]) {
      continue;
    }

    const count = matchCounts[column];
    if (count > maxMatches) {
      maxMatches = count;
      bestColumn = column;
      continue;
    }

    if (count === maxMatches && count > 0 && bestColumn && isHigherPriorityColumn(column, bestColumn)) {
      bestColumn = column;
    }
  }

  return maxMatches > 0 ? bestColumn : getFallbackColumn(columns);
};

export class MetaDataUtil {
  /**
   * Compute the best matching metadata column for the given FASTA sequence IDs.
   */
  public static readonly findBestMatchingColumn = (
    columns: string[],
    recordsByColumn: Record<string, Record<string, MetadataRecord>>,
    fastaIds: string[],
  ): { bestColumn: null | string; matchCounts: Record<string, number> } => {
    const matchCounts = MetaDataUtil.getMatchCounts(columns, recordsByColumn, fastaIds);
    if (!columns || !recordsByColumn || !fastaIds || fastaIds.length === 0) {
      return { bestColumn: null, matchCounts: {} };
    }

    const bestColumn = findMostMatchingColumn(columns, recordsByColumn, matchCounts);
    return { bestColumn, matchCounts };
  };

  public static getGroupId(metaData: MetadataParseResult): string {
    if (!metaData?.columns?.includes('groupId')) {
      return '';
    }

    return Object.keys(metaData.recordsByColumn.groupId)?.[0] ?? '';
  }

  public static getHighlightedIds(query: string, allAccessions: string[], metadataRecords: MetadataRecord[], matchKeyField: null | string = null): string[] {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      return [];
    }

    const matched = new Set<string>();

    // Check accession names / fasta IDs
    allAccessions.forEach((acc) => {
      if (acc.toLowerCase().includes(trimmed)) {
        matched.add(acc);
      }
    });

    // Check metadata records
    metadataRecords.forEach((rec) => {
      const acc =
        (matchKeyField && rec[matchKeyField]) ||
        rec.displayName ||
        rec.accessionVersion ||
        rec.accession ||
        rec.id ||
        rec.submissionId ||
        rec.SampleID;
      if (acc) {
        const matchesAnyField = Object.values(rec).some(
          (val) => typeof val === 'string' && val.toLowerCase().includes(trimmed),
        );
        if (matchesAnyField) {
          matched.add(acc);
        }
      }
    });

    return Array.from(matched);
  }

  /**
   * Count FASTA sequence ID matches for each metadata column.
   */
  public static readonly getMatchCounts = (
    columns: string[],
    recordsByColumn: Record<string, Record<string, MetadataRecord>>,
    fastaIds: string[],
  ): Record<string, number> => {
    const matchCounts: Record<string, number> = {};

    if (!columns || !recordsByColumn || !fastaIds || fastaIds.length === 0) {
      return matchCounts;
    }

    for (const col of columns) {
      const colDict = recordsByColumn[col];
      if (!colDict) {
        continue;
      }

      let count = 0;
      for (const id of fastaIds) {
        if (colDict[id]) {
          count++;
        }
      }
      matchCounts[col] = count;
    }

    return matchCounts;
  };

  /**
   * Retrieve metadata record for a given sample/node name with fallback strategies.
   */
  public static readonly getRecordForSample = (
    metadata: MetadataParseResult | null | undefined,
    sampleId: string,
    matchKeyField?: null | string,
  ): MetadataRecord | undefined => {
    if (!metadata || !sampleId) {
      return undefined;
    }

    // 1. If matchKeyField is specified and exists, check it first
    if (matchKeyField && metadata.recordsByColumn?.[matchKeyField]) {
      const rec = metadata.recordsByColumn[matchKeyField][sampleId];
      if (rec) {
        return rec;
      }
    }

    // 2. Check displayName
    if (metadata.recordsByColumn?.['displayName']?.[sampleId]) {
      return metadata.recordsByColumn['displayName'][sampleId];
    }

    // 3. Check accessionVersion
    if (metadata.recordsByColumn?.['accessionVersion']?.[sampleId]) {
      return metadata.recordsByColumn['accessionVersion'][sampleId];
    }

    // 4. Check accession maps
    if (metadata.recordsByAccession[sampleId]) {
      return metadata.recordsByAccession[sampleId];
    }
    if (metadata.recordsBySampleId[sampleId]) {
      return metadata.recordsBySampleId[sampleId];
    }

    // 5. Broad search through all indexed columns
    if (metadata.recordsByColumn) {
      for (const col of Object.keys(metadata.recordsByColumn)) {
        const match = metadata.recordsByColumn[col][sampleId];
        if (match) {
          return match;
        }
      }
    }

    return undefined;
  };

  public static parseTsv(content: string): MetadataParseResult {
    if (!content?.trim()) {
      return {
        columns: [],
        error: 'Empty metadata content provided.',
        records: [],
        recordsByAccession: {},
        recordsByColumn: {},
        recordsBySampleId: {},
      };
    }

    const lines = content.trim().split('\n');
    if (lines.length < 2) {
      return {
        columns: [],
        error: 'Metadata file must contain at least a header row and one data row.',
        records: [],
        recordsByAccession: {},
        recordsByColumn: {},
        recordsBySampleId: {},
      };
    }

    // Parse header row
    const headerLine = lines[0].trim();
    let delimiter = '\t';
    if (!headerLine.includes('\t') && headerLine.includes(',')) {
      delimiter = ',';
    }
    const columns = headerLine
      .split(delimiter)
      .map((col) => col.trim().replace(/^["']|["']$/g, ''))
      .filter((c) => c.length > 0);

    const records: MetadataRecord[] = [];
    const recordsByAccession: Record<string, MetadataRecord> = {};
    const recordsBySampleId: Record<string, MetadataRecord> = {};
    const recordsByColumn: Record<string, Record<string, MetadataRecord>> = {};

    columns.forEach((col) => {
      recordsByColumn[col] = {};
    });

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) {
        continue;
      }

      const values = line.split(delimiter).map((val) => val.trim().replace(/^["']|["']$/g, ''));
      const record: MetadataRecord = {};

      columns.forEach((col, colIdx) => {
        const val = values[colIdx] ?? '';
        record[col] = val;
        if (val) {
          recordsByColumn[col][val] = record;
        }
      });

      records.push(record);

      // Index by potential ID keys
      const accessionKey =
        record.displayName ||
        record.accessionVersion ||
        record.accession ||
        record.id ||
        record.submissionId ||
        record.strain ||
        record.isolate ||
        record.name;

      if (accessionKey) {
        recordsByAccession[accessionKey] = record;
      }

      const sampleIdKey =
        record.SampleID ||
        record.sampleId ||
        record.sample_id ||
        record.specimenCollectorSampleId ||
        record.id;

      if (sampleIdKey) {
        recordsBySampleId[sampleIdKey] = record;
      }
    }

    return {
      columns,
      records,
      recordsByAccession,
      recordsByColumn,
      recordsBySampleId,
    };
  }
}
