import type { ConsensusParams } from '../../models/pipeline.models';

const BASE_SYMBOLS = ['A', 'C', 'G', 'T'] as const;
const CIGAR_PATTERN = /(\d+)([MIDNSHP=X])/g;
const UNMAPPED_FLAG = 0x4;
const SECONDARY_FLAG = 0x100;
const QC_FAIL_FLAG = 0x200;
const DUPLICATE_FLAG = 0x400;

const IUPAC_BASES: Record<string, Set<string>> = {
  A: new Set(['A']),
  B: new Set(['C', 'G', 'T']),
  C: new Set(['C']),
  D: new Set(['A', 'G', 'T']),
  G: new Set(['G']),
  H: new Set(['A', 'C', 'T']),
  K: new Set(['G', 'T']),
  M: new Set(['A', 'C']),
  R: new Set(['A', 'G']),
  S: new Set(['C', 'G']),
  T: new Set(['T']),
  U: new Set(['T']),
  V: new Set(['A', 'C', 'G']),
  W: new Set(['A', 'T']),
  Y: new Set(['C', 'T']),
};

const IUPAC_SYMBOLS = [
  ['A', 'A'],
  ['C', 'C'],
  ['AC', 'M'],
  ['G', 'G'],
  ['AG', 'R'],
  ['CG', 'S'],
  ['ACG', 'V'],
  ['T', 'T'],
  ['AT', 'W'],
  ['CT', 'Y'],
  ['ACT', 'H'],
  ['GT', 'K'],
  ['AGT', 'D'],
  ['CGT', 'B'],
  ['ACGT', 'N'],
] as const;

type InsertionObservation = Map<string, string>;
type Observation = Map<string, Set<string>>;

const getBaseSet = (base: string): null | Set<string> => {
  return IUPAC_BASES[base.toUpperCase()] ?? null;
};

const addObservation = (
  observations: Observation[],
  position: number,
  recordId: string,
  base: string,
): void => {
  const normalizedPosition = observations[position] ?? new Map<string, Set<string>>();
  const recordBases = normalizedPosition.get(recordId) ?? new Set<string>();
  recordBases.add(base.toUpperCase());
  normalizedPosition.set(recordId, recordBases);
  observations[position] = normalizedPosition;
};

const callIupac = (bases: Set<string>): string => {
  const joined = BASE_SYMBOLS.filter((base) => bases.has(base)).join('');
  return IUPAC_SYMBOLS.find(([key]) => key === joined)?.[1] ?? 'N';
};

const getSelectedBaseSupport = (
  observations: Observation,
  params: ConsensusParams,
): {
  bases: Set<string>;
  informativeDepth: number;
  observedDepth: number;
} => {
  const observedDepth = observations.size;
  let informativeDepth = 0;
  const support = new Map<string, number>(
    BASE_SYMBOLS.map((base) => [base, 0]),
  );

  for (const symbols of observations.values()) {
    const supportedBases = new Set<string>();
    for (const symbol of symbols) {
      if (symbol === '-') {
        continue;
      }
      const expanded = getBaseSet(symbol);
      if (!expanded) {
        continue;
      }
      for (const base of expanded) {
        supportedBases.add(base);
      }
    }
    for (const base of supportedBases) {
      support.set(base, (support.get(base) ?? 0) + 1);
    }
    if (supportedBases.size > 0) {
      informativeDepth += 1;
    }
  }

  const rankedBases = BASE_SYMBOLS
    .map((base) => ({ base, count: support.get(base) ?? 0 }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count);

  if (rankedBases.length === 0) {
    return {
      bases: new Set(),
      informativeDepth,
      observedDepth,
    };
  }

  const topCount = rankedBases[0].count;
  const selectedBases = new Set<string>([rankedBases[0].base]);
  if (params.callAmbiguous) {
    for (const candidate of rankedBases.slice(1)) {
      if (candidate.count / topCount >= params.hetFract) {
        selectedBases.add(candidate.base);
      }
    }
  }

  return {
    bases: selectedBases,
    informativeDepth,
    observedDepth,
  };
};

const callReferenceBase = (
  observations: Observation | undefined,
  params: ConsensusParams,
): string => {
  if (!observations || observations.size === 0) {
    return 'N';
  }

  const {
    bases,
    informativeDepth,
  } = getSelectedBaseSupport(observations, params);
  const deletionOnly = Array.from(observations.values())
    .every((symbols) => symbols.has('-'));
  if (deletionOnly) {
    return params.showDel ? '*' : '';
  }
  if (informativeDepth < params.minDepth) {
    return 'N';
  }
  if (bases.size === 0) {
    return 'N';
  }

  let supportedRecords = 0;
  for (const symbols of observations.values()) {
    const supportsSelectedBase = Array.from(symbols).some((symbol) => {
      if (symbol === '-') {
        return false;
      }
      const expanded = getBaseSet(symbol);
      return Boolean(expanded && Array.from(expanded).some((base) => bases.has(base)));
    });
    if (supportsSelectedBase) {
      supportedRecords += 1;
    }
  }

  if (supportedRecords / informativeDepth < params.callFract) {
    return 'N';
  }

  const deletionCount = Array.from(observations.values())
    .filter((symbols) => symbols.has('-'))
    .length;
  const baseSupportCount = supportedRecords;
  if (deletionCount > baseSupportCount) {
    return params.showDel ? '*' : '';
  }

  return callIupac(bases);
};

const callInsertion = (
  observations: InsertionObservation | undefined,
  params: ConsensusParams,
): string => {
  if (!params.showIns || !observations || observations.size < params.minDepth) {
    return '';
  }

  const maxLength = Math.max(
    0,
    ...Array.from(observations.values(), (sequence) => sequence.length),
  );
  let consensus = '';

  for (let index = 0; index < maxLength; index += 1) {
    const columnObservations: Observation = new Map();
    for (const [recordId, sequence] of observations) {
      const base = sequence[index];
      if (base) {
        addObservation([columnObservations], 0, recordId, base);
      }
    }
    const calledBase = callReferenceBase(columnObservations, params);
    if (!calledBase) {
      continue;
    }
    consensus += calledBase;
  }

  return consensus;
};

export type ReferenceFreeConsensusResult = {
  sequence: string;
};

/**
 * Calls consensus directly from aligned SAM records. Reference bases are used
 * only as coordinates; every call is derived exclusively from observed records.
 */
export const callReferenceFreeConsensus = (options: {
  params: ConsensusParams;
  referenceLength: number;
  samText: string;
}): ReferenceFreeConsensusResult => {
  const {
    params,
    referenceLength,
    samText,
  } = options;
  const observations = Array.from(
    { length: Math.max(0, referenceLength) },
    (): Observation => new Map<string, Set<string>>(),
  );
  const insertionObservations = Array.from(
    { length: Math.max(0, referenceLength) + 1 },
    (): InsertionObservation => new Map<string, string>(),
  );

  for (const rawLine of samText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('@')) {
      continue;
    }
    const fields = line.split('\t');
    if (fields.length < 11) {
      continue;
    }

    const recordId = fields[0];
    const flag = Number.parseInt(fields[1], 10);
    const referenceStart = Number.parseInt(fields[3], 10);
    const cigar = fields[5];
    const sequence = fields[9];
    if (
      Number.isNaN(flag) ||
      Number.isNaN(referenceStart) ||
      !cigar ||
      cigar === '*' ||
      !sequence ||
      sequence === '*' ||
      (flag & (UNMAPPED_FLAG | SECONDARY_FLAG | QC_FAIL_FLAG | DUPLICATE_FLAG)) !== 0
    ) {
      continue;
    }

    let referencePosition = referenceStart - 1;
    let queryPosition = 0;
    CIGAR_PATTERN.lastIndex = 0;
    let match = CIGAR_PATTERN.exec(cigar);
    while (match) {
      const operationLength = Number.parseInt(match[1], 10);
      const operation = match[2];

      if (operation === 'M' || operation === '=' || operation === 'X') {
        for (let offset = 0; offset < operationLength; offset += 1) {
          const target = referencePosition + offset;
          const base = sequence[queryPosition + offset];
          if (target >= 0 && target < referenceLength && base) {
            addObservation(observations, target, recordId, base);
          }
        }
        referencePosition += operationLength;
        queryPosition += operationLength;
      } else if (operation === 'I') {
        const insertion = sequence.slice(queryPosition, queryPosition + operationLength);
        if (referencePosition >= 0 && referencePosition <= referenceLength && insertion) {
          insertionObservations[referencePosition].set(recordId, insertion);
        }
        queryPosition += operationLength;
      } else if (operation === 'D' || operation === 'N') {
        for (let offset = 0; offset < operationLength; offset += 1) {
          const target = referencePosition + offset;
          if (target >= 0 && target < referenceLength) {
            addObservation(observations, target, recordId, '-');
          }
        }
        referencePosition += operationLength;
      } else if (operation === 'S') {
        queryPosition += operationLength;
      }

      match = CIGAR_PATTERN.exec(cigar);
    }
  }

  let consensus = '';
  for (let position = 0; position <= referenceLength; position += 1) {
    consensus += callInsertion(insertionObservations[position], params);
    if (position < referenceLength) {
      consensus += callReferenceBase(observations[position], params);
    }
  }

  return { sequence: consensus };
};
