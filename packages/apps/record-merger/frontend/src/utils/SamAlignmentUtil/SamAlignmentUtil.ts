export type CigarOperation = {
  length: number;
  op: string;
};

export type SamAlignmentRecord = {
  cigar: string;
  flag: number;
  recordId: string;
  refStart: number;
  seq: string;
};

export const BASE_SYMBOLS = ['A', 'C', 'G', 'T'] as const;

export const SAM_UNMAPPED_FLAG = 0x4;
export const SAM_SECONDARY_FLAG = 0x100;
export const SAM_QC_FAIL_FLAG = 0x200;
export const SAM_DUPLICATE_FLAG = 0x400;

const CIGAR_OP_PATTERN = /(\d+)([MIDNSHP=X])/g;

const IUPAC_AMBIGUITY_BASES: Record<string, readonly string[]> = {
  B: ['C', 'G', 'T'],
  D: ['A', 'G', 'T'],
  H: ['A', 'C', 'T'],
  K: ['G', 'T'],
  M: ['A', 'C'],
  R: ['A', 'G'],
  S: ['C', 'G'],
  V: ['A', 'C', 'G'],
  W: ['A', 'T'],
  Y: ['C', 'T'],
};

export const IUPAC_AMBIGUITY_DESCRIPTIONS: Record<string, string> = Object.fromEntries(
  Object.entries(IUPAC_AMBIGUITY_BASES).map(([symbol, bases]) => [symbol, bases.join(' / ')]),
);

const IUPAC_BASE_SETS: Record<string, ReadonlySet<string>> = {
  A: new Set(['A']),
  C: new Set(['C']),
  G: new Set(['G']),
  T: new Set(['T']),
  U: new Set(['T']),
  ...Object.fromEntries(
    Object.entries(IUPAC_AMBIGUITY_BASES).map(([symbol, bases]) => [symbol, new Set(bases)]),
  ),
};

const IUPAC_BY_SORTED_BASES = new Map<string, string>([
  ['A', 'A'],
  ['ACGT', 'N'],
  ['C', 'C'],
  ['G', 'G'],
  ['T', 'T'],
  ...Object.entries(IUPAC_AMBIGUITY_BASES).map(([symbol, bases]): [string, string] => [
    bases.join(''),
    symbol,
  ]),
]);

export const getIupacBaseSet = (base: string): null | ReadonlySet<string> => (
  IUPAC_BASE_SETS[base.toUpperCase()] ?? null
);

export const callIupacSymbol = (bases: ReadonlySet<string>): string => {
  const joined = BASE_SYMBOLS.filter((base) => bases.has(base)).join('');
  return IUPAC_BY_SORTED_BASES.get(joined) ?? 'N';
};

export const forEachCigarOperation = (
  cigar: string,
  visitor: (operation: CigarOperation) => void,
): void => {
  for (const match of cigar.matchAll(CIGAR_OP_PATTERN)) {
    visitor({
      length: Number.parseInt(match[1], 10),
      op: match[2],
    });
  }
};

export const parseSamAlignments = (
  samText: string,
  options: {
    excludeFlags?: number;
    minFields?: number;
  } = {},
): SamAlignmentRecord[] => {
  const {
    excludeFlags = SAM_UNMAPPED_FLAG | SAM_SECONDARY_FLAG,
    minFields = 10,
  } = options;
  const records: SamAlignmentRecord[] = [];

  for (const rawLine of samText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('@')) {
      continue;
    }

    const fields = line.split('\t');
    if (fields.length < minFields) {
      continue;
    }

    const recordId = fields[0];
    const flag = Number.parseInt(fields[1], 10);
    const refStart = Number.parseInt(fields[3], 10);
    const cigar = fields[5];
    const seq = fields[9];

    if (
      Number.isNaN(flag) ||
      Number.isNaN(refStart) ||
      refStart < 1 ||
      (flag & excludeFlags) !== 0 ||
      !cigar ||
      cigar === '*' ||
      !seq ||
      seq === '*'
    ) {
      continue;
    }

    records.push({
      cigar,
      flag,
      recordId,
      refStart,
      seq,
    });
  }

  return records;
};
