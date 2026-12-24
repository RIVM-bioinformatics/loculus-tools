import { singleton } from 'tsyringe';
import { SubscribableAbstract } from '@gen-epix/ui-core/classes/abstracts/SubscribableAbstract';
import { Subject } from '@gen-epix/ui-core/classes/Subject';
import Keycloak from 'keycloak-js';

import type { FastaSequence } from '../../../models/fasta.models';
import type {
  MetadataParseResult,
  MetadataRecord,
} from '../../../models/metadata.models';
import { FastaUtil } from '../../../utils/FastaUtil';
import { MetaDataUtil } from '../../../utils/MetaDataUtil';
import { UrlUtil } from '../../../utils/UrlUtil';

export type LoculusReferenceGenome = {
  nucleotideSequences: {
    name: string;
    sequence: string;
  }[];
};

export type LoculusServiceSubject = {
  authenticated: boolean;
  initialized: boolean;
};

export type RevisedSequences = {
  addedSequencesWithoutMetadata: string[];
  fasta: string;
  groupId: string;
  metadata: string;
  removedSequences: string[];
  sequenceCount: number;
};

export type Submission = {
  fasta: string;
  groupId: number;
  metadata: string;
  sequenceCount: number;
};

type SubmissionOutputField = {
  header: string;
  sourceColumn: string;
};

type SubmissionRecordIndexes = {
  ambiguousIdsByColumn: Map<string, Set<string>>;
  recordsByColumn: Map<string, Map<string, MetadataRecord>>;
};

@singleton()
export class LoculusService extends SubscribableAbstract<LoculusServiceSubject> {
  public get code(): null | string {
    return this.keycloak?.idToken ?? null;
  }
  private keycloak: Keycloak | null = null;

  public constructor() {
    super(new Subject<LoculusServiceSubject>({
      authenticated: false,
      initialized: false,
    }));
  }

  public static createReferenceGenomeUrl(apiUrl: string, sourceOrganism: string): string {
    if (!UrlUtil.isValidResourceUrl(apiUrl) || sourceOrganism.trim() === '') {
      throw new Error('The Loculus API URL or source organism is invalid.');
    }
    return `${apiUrl.replace(/\/+$/, '')}/${encodeURIComponent(sourceOrganism.trim())}/sample/referenceGenome?downloadAsFile=false`;
  }

  public static createRevisedSequences(
    fasta: string,
    metaData: MetadataParseResult,
    rawFasta: string = fasta,
  ): RevisedSequences {
    const parsedFasta = FastaUtil.parseFasta(fasta);
    if (parsedFasta.error) {
      throw new Error(parsedFasta.error);
    }
    const parsedRawFasta = FastaUtil.parseFasta(rawFasta);
    if (parsedRawFasta.error) {
      throw new Error(parsedRawFasta.error);
    }

    const editedSequenceIds = new Set(parsedFasta.sequences.map((sequence) => sequence.id));
    const originalSequenceIds = new Set(parsedRawFasta.sequences.map((sequence) => sequence.id));
    const matchingSequences = parsedFasta.sequences.filter((sequence) => (
      LoculusService.hasMetadataMatch(metaData, sequence.id)
    ));
    const matchingIds = new Set(matchingSequences.map((sequence) => sequence.id));
    const metadataRows = metaData.records.filter((record) => (
      Object.values(record).some((value) => matchingIds.has(value))
    ));

    return {
      addedSequencesWithoutMetadata: parsedFasta.sequences
        .filter((sequence) => (
          !originalSequenceIds.has(sequence.id) &&
          !LoculusService.hasMetadataMatch(metaData, sequence.id)
        ))
        .map((sequence) => sequence.id),
      fasta: matchingSequences.map((sequence) => `>${sequence.header}\n${sequence.sequence}`).join('\n'),
      groupId: MetaDataUtil.getGroupId(metaData),
      metadata: [
        metaData.columns.join('\t'),
        ...metadataRows.map((record) => metaData.columns.map((column) => record[column] ?? '').join('\t')),
      ].join('\n'),
      removedSequences: parsedRawFasta.sequences
        .filter((sequence) => !editedSequenceIds.has(sequence.id))
        .map((sequence) => sequence.id),
      sequenceCount: matchingSequences.length,
    };
  }

  public static createSubmission(fasta: string, metaData: MetadataParseResult): Submission {
    if (metaData.error) {
      throw new Error(metaData.error);
    }
    if (metaData.records.length === 0) {
      throw new Error('Metadata must contain at least one record.');
    }

    const parsedFasta = FastaUtil.parseFasta(fasta);
    if (parsedFasta.error) {
      throw new Error(parsedFasta.error);
    }
    if (parsedFasta.sequences.some((sequence) => sequence.sequence.length === 0)) {
      throw new Error('Every FASTA record must include sequence data.');
    }

    const idColumn = LoculusService.findSubmissionIdColumn(metaData);
    if (!idColumn) {
      throw new Error('Metadata must contain a unique, non-empty id, submissionId, sampleId, sample_id, sample id, strain, isolate, or name column.');
    }

    const groupIdColumn = LoculusService.findColumn(metaData.columns, 'groupId');
    if (!groupIdColumn) {
      throw new Error('Metadata must contain a groupId column to submit to Loculus.');
    }
    const groupIds = metaData.records.map((record) => record[groupIdColumn]?.trim() ?? '');
    if (groupIds.some((groupId) => groupId.length === 0) || new Set(groupIds).size !== 1) {
      throw new Error('All metadata records must belong to the same group.');
    }

    const groupId = Number(groupIds[0]);
    if (!Number.isInteger(groupId) || groupId < -2147483648 || groupId > 2147483647) {
      throw new Error('The metadata groupId must be a valid 32-bit integer.');
    }

    const matchingColumnNames = [
      'accessionVersion',
      'accession',
      'id',
      'submissionId',
      'sampleId',
      'sample_id',
      'sample id',
      'strain',
      'isolate',
      'name',
    ];
    const matchingColumns = [...new Set(
      matchingColumnNames
        .map((name) => LoculusService.findColumn(metaData.columns, name))
        .filter((column): column is string => column !== undefined),
    )];
    const indexes = LoculusService.indexMetadataRecords(metaData.records, matchingColumns);
    const { fasta: submissionFasta, matchedRecords } = LoculusService.createSubmissionSequences(
      parsedFasta.sequences,
      idColumn,
      matchingColumns,
      indexes,
      metaData.records.length,
    );
    const outputFields = LoculusService.createSubmissionOutputFields(metaData.columns, idColumn);

    const submissionMetadata = [
      outputFields.map((field) => field.header).join('\t'),
      ...matchedRecords.map((record) => outputFields.map((field) => (
        field.header === 'id'
          ? record[idColumn]?.trim() ?? ''
          : record[field.sourceColumn] ?? ''
      )).join('\t')),
    ].join('\n');

    return {
      fasta: submissionFasta.join('\n'),
      groupId,
      metadata: submissionMetadata,
      sequenceCount: submissionFasta.length,
    };
  }

  public static createSubmissionUrl(returnUrl: string, targetOrganism: string, groupId: number): string {
    if (!UrlUtil.isValidResourceUrl(returnUrl) ||
      targetOrganism.trim() === '' ||
      !Number.isInteger(groupId) ||
      groupId < -2147483648 ||
      groupId > 2147483647) {
      throw new Error('The Loculus submission URL, target organism, or groupId is invalid.');
    }

    let baseUrlLength = returnUrl.length;
    while (baseUrlLength > 0 && returnUrl[baseUrlLength - 1] === '/') {
      baseUrlLength -= 1;
    }
    const baseUrl = returnUrl.slice(0, baseUrlLength);
    const organismPath = encodeURIComponent(targetOrganism.trim());
    const query = new URLSearchParams({
      dataUseTermsType: 'OPEN',
      groupId: String(groupId),
    });
    return `${baseUrl}/${organismPath}/submit?${query}`;
  }

  public static parseReferenceGenomeResponse(value: unknown): LoculusReferenceGenome {
    if (!value || typeof value !== 'object' || !('nucleotideSequences' in value)) {
      throw new Error('The Loculus reference genome response is missing nucleotideSequences.');
    }
    const nucleotideSequences = value.nucleotideSequences;
    if (!Array.isArray(nucleotideSequences) || nucleotideSequences.length === 0) {
      throw new Error('The Loculus reference genome response contains no nucleotide sequences.');
    }

    const parsedSequences = (nucleotideSequences as unknown[]).map((entry, index) => {
      if (!entry || typeof entry !== 'object' || !('sequence' in entry) || typeof entry.sequence !== 'string') {
        throw new Error(`The Loculus reference genome nucleotide sequence at index ${index} is invalid.`);
      }
      const sequence = entry.sequence.trim();
      if (!sequence) {
        throw new Error(`The Loculus reference genome nucleotide sequence at index ${index} is empty.`);
      }
      const name = 'name' in entry && typeof entry.name === 'string' && entry.name.trim()
        ? entry.name.trim()
        : `segment-${index + 1}`;
      return { name, sequence };
    });

    return { nucleotideSequences: parsedSequences };
  }

  public static referenceGenomeToFasta(referenceGenome: LoculusReferenceGenome): string {
    return `${referenceGenome.nucleotideSequences
      .map(({ name, sequence }) => `>${name}\n${sequence}`)
      .join('\n')}\n`;
  }

  private static createSubmissionOutputFields(
    columns: string[],
    idColumn: string,
  ): SubmissionOutputField[] {
    const accessionColumns = new Set(['accession', 'accessionversion']);
    const existingIdColumn = LoculusService.findColumn(columns, 'id');
    const outputFields = columns
      .filter((column) => !accessionColumns.has(column.toLowerCase()))
      .filter((column) => !(
        column === idColumn &&
        idColumn.toLowerCase() === 'submissionid' &&
        existingIdColumn !== undefined
      ))
      .map((column) => {
        if (column.toLowerCase() === 'id') {
          return { header: 'id', sourceColumn: idColumn };
        }
        if (!existingIdColumn && column === idColumn && column.toLowerCase() === 'submissionid') {
          return { header: 'id', sourceColumn: idColumn };
        }
        return { header: column, sourceColumn: column };
      });

    if (!outputFields.some((field) => field.header === 'id')) {
      outputFields.unshift({ header: 'id', sourceColumn: idColumn });
    }
    if (new Set(outputFields.map((field) => field.header.toLowerCase())).size !== outputFields.length) {
      throw new Error('Metadata contains duplicate columns after removing accession fields.');
    }

    return outputFields;
  }

  private static createSubmissionSequences(
    sequences: FastaSequence[],
    idColumn: string,
    matchingColumns: string[],
    indexes: SubmissionRecordIndexes,
    metadataRecordCount: number,
  ): { fasta: string[]; matchedRecords: MetadataRecord[] } {
    const matchedRecords: MetadataRecord[] = [];
    const targetIds = new Set<string>();
    const fasta = sequences.map((sequence) => {
      const sourceId = sequence.header.split(/[|\t]/)[0].trim();
      const sequenceIds = [...new Set([sequence.id, sourceId])];
      const matchedRecord = LoculusService.findMatchingMetadataRecord(sequenceIds, matchingColumns, indexes);

      if (!matchedRecord) {
        throw new Error(`No metadata record matches FASTA sequence "${sourceId}".`);
      }

      const targetId = matchedRecord[idColumn]?.trim() ?? '';
      if (!targetId) {
        throw new Error(`Metadata has no submission id for FASTA sequence "${sourceId}".`);
      }
      if (targetIds.has(targetId)) {
        throw new Error(`Submission id "${targetId}" is used by more than one FASTA sequence.`);
      }
      targetIds.add(targetId);
      matchedRecords.push(matchedRecord);
      return `>${targetId}\n${sequence.sequence}`;
    });

    const matchedRecordCount = new Set(matchedRecords).size;
    if (matchedRecordCount !== metadataRecordCount) {
      const unmatchedRecordCount = metadataRecordCount - matchedRecordCount;
      throw new Error(`${unmatchedRecordCount} metadata record(s) do not match a FASTA sequence.`);
    }

    return { fasta, matchedRecords };
  }

  private static findColumn(columns: string[], name: string): string | undefined {
    return columns.find((column) => column.toLowerCase() === name.toLowerCase());
  }

  private static findMatchingMetadataRecord(
    candidateIds: string[],
    matchingColumns: string[],
    indexes: SubmissionRecordIndexes,
  ): MetadataRecord | undefined {
    for (const candidateId of candidateIds) {
      for (const column of matchingColumns) {
        if (indexes.ambiguousIdsByColumn.get(column)?.has(candidateId)) {
          continue;
        }
        const record = indexes.recordsByColumn.get(column)?.get(candidateId);
        if (record) {
          return record;
        }
      }
    }
    return undefined;
  }

  private static findSubmissionIdColumn(metaData: MetadataParseResult): string | undefined {
    const candidates = ['id', 'submissionId', 'sampleId', 'sample_id', 'sample id', 'strain', 'isolate', 'name'];
    return candidates
      .map((candidate) => LoculusService.findColumn(metaData.columns, candidate))
      .find((column): column is string => {
        if (!column || metaData.records.length === 0) {
          return false;
        }

        const ids = metaData.records.map((record) => record[column]?.trim() ?? '');
        return ids.every((id) => id.length > 0) &&
          new Set(ids).size === ids.length;
      });
  }

  private static hasMetadataMatch(metaData: MetadataParseResult, sequenceId: string): boolean {
    return Object.values(metaData.recordsByColumn).some((recordsByValue) => recordsByValue[sequenceId]);
  }

  private static indexMetadataRecords(
    records: MetadataRecord[],
    matchingColumns: string[],
  ): SubmissionRecordIndexes {
    const recordsByColumn = new Map<string, Map<string, MetadataRecord>>();
    const ambiguousIdsByColumn = new Map<string, Set<string>>();

    for (const column of matchingColumns) {
      const recordsByValue = new Map<string, MetadataRecord>();
      const ambiguousValues = new Set<string>();
      for (const record of records) {
        const value = record[column]?.trim() ?? '';
        if (!value || ambiguousValues.has(value)) {
          continue;
        }
        if (recordsByValue.has(value)) {
          recordsByValue.delete(value);
          ambiguousValues.add(value);
          continue;
        }
        recordsByValue.set(value, record);
      }
      recordsByColumn.set(column, recordsByValue);
      ambiguousIdsByColumn.set(column, ambiguousValues);
    }

    return { ambiguousIdsByColumn, recordsByColumn };
  }

  public clear(): void {
    this.keycloak = null;
    this.next({
      authenticated: false,
      initialized: false,
    });
  }

  /**
   * Fetches the source organism reference genome from a Loculus pathogen API router.
   */
  public async fetchReferenceGenomeFasta(kwArgs: {
    apiUrl: string;
    signal?: AbortSignal;
    sourceOrganism: string;
  }): Promise<string> {
    const { apiUrl, signal, sourceOrganism } = kwArgs;
    const url = LoculusService.createReferenceGenomeUrl(apiUrl, sourceOrganism);
    const token = this.keycloak?.token;
    const response = await fetch(url, {
      headers: {
        accept: 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      signal,
    });
    if (!response.ok) {
      throw new Error(`Failed to fetch Loculus reference genome (${response.status})`);
    }
    const referenceGenome = LoculusService.parseReferenceGenomeResponse(await response.json());
    if (referenceGenome.nucleotideSequences.length !== 1) {
      throw new Error(
        `The record merger currently supports a single reference sequence, but ${sourceOrganism} has ${referenceGenome.nucleotideSequences.length}.`,
      );
    }
    return LoculusService.referenceGenomeToFasta(referenceGenome);
  }

  public async init(kwArgs: { authClientId: string; authEndpoint: string; authRealm: string }): Promise<void> {
    const { authClientId, authEndpoint, authRealm } = kwArgs;
    this.next({
      authenticated: false,
      initialized: false,
    });
    if (authClientId.trim() === '' ||
      authRealm.trim() === '' ||
      !UrlUtil.isValidResourceUrl(authEndpoint)) {
      console.error('Refusing to initialize authentication with invalid Loculus configuration.');
      return;
    }
    let authenticated = false;
    let isInitialized = false;
    let initializedKeycloak: Keycloak | null = null;

    try {
      const keycloak = new Keycloak({
        clientId: authClientId,
        realm: authRealm,
        url: authEndpoint,
      });
      initializedKeycloak = keycloak;
      this.keycloak = keycloak;
      keycloak.onAuthLogout = () => {
        this.next({
          authenticated: false,
          initialized: true,
        });
      };
      keycloak.onTokenExpired = () => {
        if (this.keycloak !== keycloak) {
          return;
        }

        void keycloak.updateToken(-1).catch((error: unknown) => {
          console.error('Failed to refresh Keycloak token:', error);
          void keycloak.clearToken();
        });
      };

      authenticated = await keycloak.init({
        enableLogging: true,
        onLoad: 'check-sso',
        pkceMethod: 'S256',
        silentCheckSsoFallback: false,
        silentCheckSsoRedirectUri: `${window.location.origin}/silent-check-sso.html`,
        useNonce: true,
      });
      isInitialized = true;
    } catch (error) {
      console.error('Failed to initialize Keycloak:', error);
    }

    if (initializedKeycloak && this.keycloak !== initializedKeycloak) {
      return;
    }

    this.next({
      authenticated,
      initialized: isInitialized,
    });
  }

  public async reviseSequences(
    fasta: string,
    metaData: MetadataParseResult,
    returnUrl: string,
    organism: string,
    abortController: AbortController,
  ): Promise<void> {
    if (!UrlUtil.isValidResourceUrl(returnUrl) || organism.trim() === '') {
      throw new Error('The Loculus return URL or organism is invalid.');
    }

    const revisedSequences = LoculusService.createRevisedSequences(fasta, metaData);

    const sequenceFasta = revisedSequences.fasta.split('\n').map((line) => {
      if (!line.startsWith('>')) {
        return line;
      }

      const header = line.slice(1);
      const accessionVersion = header.split(/[|\t]/)[0].trim();
      const submissionId = metaData.recordsByColumn.accessionVersion?.[accessionVersion]?.submissionId;
      if (!submissionId) {
        throw new Error(`Metadata is missing a submissionId for accessionVersion "${accessionVersion}".`);
      }

      return `>${submissionId}${header.slice(accessionVersion.length)}`;
    }).join('\n');

    const url = `${returnUrl.replace(/\/$/, '')}/${encodeURIComponent(organism)}/revise?${new URLSearchParams({
      dataUseTermsType: 'OPEN',
      groupId: revisedSequences.groupId,
    })}`;

    await this.postSequencePayload({
      abortController,
      errorPrefix: 'Failed to revise sequences',
      fasta: sequenceFasta,
      metadataTsv: revisedSequences.metadata,
      url,
    });
  }

  /**
   * Submit a single combined consensus sequence and its metadata TSV to Loculus.
   */
  public async submitCombinedSequence(kwArgs: {
    abortController: AbortController;
    dataUseTermsType?: string;
    fasta: string;
    groupId?: string;
    metadataTsv: string;
    organism: string;
    returnUrl: string;
  }): Promise<void> {
    const {
      abortController,
      dataUseTermsType = 'OPEN',
      fasta,
      groupId,
      metadataTsv,
      organism,
      returnUrl,
    } = kwArgs;

    const searchParams = new URLSearchParams({
      dataUseTermsType,
      ...(groupId ? { groupId } : {}),
    });
    const url = `${returnUrl.replace(/\/$/, '')}/${encodeURIComponent(organism)}/submit?${searchParams}`;

    await this.postSequencePayload({
      abortController,
      errorPrefix: 'Failed to submit combined record',
      fasta,
      metadataTsv,
      url,
    });
  }

  public async submitSequences(
    submission: Submission,
    returnUrl: string,
    targetOrganism: string,
    abortController: AbortController,
  ): Promise<void> {
    const token = this.keycloak?.token;
    if (!token) {
      throw new Error('You must be authenticated to submit data to Loculus.');
    }

    const url = LoculusService.createSubmissionUrl(returnUrl, targetOrganism, submission.groupId);
    const body = new FormData();
    body.append('sequenceFile', new File([submission.fasta], 'sequences.fasta', { type: 'text/plain' }));
    body.append(
      'metadataFile',
      new File([submission.metadata], 'metadata.tsv', { type: 'text/tab-separated-values' }),
    );

    const response = await fetch(url, {
      body,
      headers: {
        // eslint-disable-next-line @typescript-eslint/naming-convention
        Authorization: `Bearer ${token}`,
      },
      method: 'POST',
      signal: abortController.signal,
    });

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new Error('Your Loculus session is no longer valid. Please log in to Loculus again in a separate tab, then try submitting again.');
      }

      const errorText = await response.text();
      throw new Error(`Failed to submit sequences (${response.status}): ${errorText || 'No error details were returned.'}`);
    }
  }

  private async postSequencePayload(kwArgs: {
    abortController: AbortController;
    errorPrefix: string;
    fasta: string;
    metadataTsv: string;
    url: string;
  }): Promise<void> {
    const { abortController, errorPrefix, fasta, metadataTsv, url } = kwArgs;

    const body = new FormData();
    body.append('sequenceFile', new File([fasta], 'sequences.fasta', { type: 'text/plain' }));
    body.append(
      'metadataFile',
      new File([metadataTsv], 'metadata.tsv', { type: 'text/tab-separated-values' }),
    );

    const response = await fetch(url, {
      body,
      headers: {
        // eslint-disable-next-line @typescript-eslint/naming-convention
        Authorization: `Bearer ${this.keycloak?.token ?? ''}`,
      },
      method: 'POST',
      signal: abortController.signal,
    });

    if (!response?.ok) {
      if (response?.status === 401 || response?.status === 403) {
        throw new Error('Your Loculus session is no longer valid. Please log in to Loculus again in a separate tab, then try uploading again.');
      }

      const errorText = await response?.text();
      throw new Error(`${errorPrefix}: ${errorText}`);
    }
  }
}
