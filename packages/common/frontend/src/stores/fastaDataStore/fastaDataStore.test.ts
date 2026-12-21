import {
  describe,
  expect,
  it,
} from 'vitest';
import { createStore } from 'zustand/vanilla';

import { LOADING_STATUS } from '../../models/fasta.models';

import {
  createFastaDataStoreActions,
  createFastaDataStoreInitialState,
} from './fastaDataStore';
import type { FastaDataStore } from './fastaDataStore';

const createTestStore = () => createStore<FastaDataStore>()((set, get) => ({
  ...createFastaDataStoreInitialState(),
  ...createFastaDataStoreActions({ get, set }),
}));

describe('fastaDataStore', () => {
  it('creates independent default state', () => {
    const first = createFastaDataStoreInitialState();
    first.columnMatchCounts.id = 1;

    expect(createFastaDataStoreInitialState()).toEqual({
      columnMatchCounts: {},
      loadingError: null,
      loadingStatus: 'IDLE',
      matchKeyField: null,
      parsedFasta: null,
      parsedMetadata: null,
      rawFasta: '',
      rawMetadata: '',
    });
  });

  it('parses FASTA and metadata, chooses a matching column, and marks the dataset ready', async () => {
    const store = createTestStore();
    const fasta = '>sample-1\nACGT\n>sample-2\nTGCA';
    const tsv = 'id\tcountry\nsample-1\tCanada\nsample-2\tFrance';

    const result = await store.getState().setData(fasta, tsv);

    expect(result.fastaResult.isAligned).toBe(true);
    expect(result.metadataResult?.records).toHaveLength(2);
    expect(store.getState()).toMatchObject({
      columnMatchCounts: { country: 0, id: 2 },
      loadingError: null,
      loadingStatus: 'SUCCESS',
      matchKeyField: 'id',
      parsedFasta: result.fastaResult,
      parsedMetadata: result.metadataResult,
      rawFasta: fasta,
      rawMetadata: tsv,
    });
  });

  it('resets prior metadata when loading FASTA without metadata', async () => {
    const store = createTestStore();
    await store.getState().setData('>old\nA', 'id\nold');

    const result = await store.getState().setData('>new\nT');

    expect(result.metadataResult).toBeUndefined();
    expect(store.getState()).toMatchObject({
      columnMatchCounts: {},
      loadingStatus: 'SUCCESS',
      matchKeyField: null,
      parsedMetadata: null,
      rawFasta: '>new\nT',
      rawMetadata: '',
    });
  });

  it('sets an error state and rejects when FASTA parsing fails', async () => {
    const store = createTestStore();

    await expect(store.getState().setData('ACGT')).rejects.toThrow(
      'FASTA sequence data appeared before its first header.',
    );
    expect(store.getState()).toMatchObject({
      loadingError: 'FASTA sequence data appeared before its first header.',
      loadingStatus: 'ERROR',
      parsedFasta: null,
      rawFasta: '',
    });
  });

  it('keeps parsed FASTA but rejects invalid metadata', async () => {
    const store = createTestStore();

    await expect(store.getState().setData('>sample\nACGT', 'id')).rejects.toThrow(
      'Metadata file must contain at least a header row and one data row.',
    );
    expect(store.getState()).toMatchObject({
      loadingError: 'Metadata file must contain at least a header row and one data row.',
      loadingStatus: 'ERROR',
      parsedFasta: { sequences: [{ id: 'sample' }] },
      parsedMetadata: null,
      rawFasta: '>sample\nACGT',
      rawMetadata: '',
    });
  });

  it('updates individual state fields and resets the complete dataset', async () => {
    const store = createTestStore();
    await store.getState().setData('>sample\nACGT');
    store.getState().setColumnMatchCounts({ id: 1 });
    store.getState().setLoadingStatus(LOADING_STATUS.LOADING);
    store.getState().setMatchKeyField('id');

    expect(store.getState()).toMatchObject({
      columnMatchCounts: { id: 1 },
      loadingStatus: 'LOADING',
      matchKeyField: 'id',
    });

    store.getState().resetDataset();

    expect(store.getState()).toMatchObject(createFastaDataStoreInitialState());
  });
});
