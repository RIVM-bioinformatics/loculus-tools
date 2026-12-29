import type { ConsensusParams } from '../../models/pipeline.models';
import {
  BASE_SYMBOLS,
  callIupacSymbol,
  forEachCigarOperation,
  getIupacBaseSet,
  parseSamAlignments,
  SAM_DUPLICATE_FLAG,
  SAM_QC_FAIL_FLAG,
  SAM_SECONDARY_FLAG,
  SAM_UNMAPPED_FLAG,
} from '../SamAlignmentUtil';

type InsertionObservation = Map<string, string>;
type Observation = Map<string, Set<string>>;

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
      const expanded = getIupacBaseSet(symbol);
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
      const expanded = getIupacBaseSet(symbol);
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
  if (deletionCount > supportedRecords) {
    return params.showDel ? '*' : '';
  }

  return callIupacSymbol(bases);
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

  const alignments = parseSamAlignments(samText, {
    excludeFlags: SAM_UNMAPPED_FLAG | SAM_SECONDARY_FLAG | SAM_QC_FAIL_FLAG | SAM_DUPLICATE_FLAG,
    minFields: 11,
  });

  for (const { cigar, recordId, refStart, seq: sequence } of alignments) {
    let referencePosition = refStart - 1;
    let queryPosition = 0;

    forEachCigarOperation(cigar, ({ length: operationLength, op: operation }) => {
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
    });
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
