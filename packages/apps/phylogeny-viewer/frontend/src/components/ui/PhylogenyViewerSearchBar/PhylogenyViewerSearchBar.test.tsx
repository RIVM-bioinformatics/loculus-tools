import 'reflect-metadata';
import {
  act,
  cleanup,
  render,
} from '@testing-library/react';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { FastaParseResult } from '@rivm-loculus-tools/common-frontend/models/fasta.models';
import type { MetadataParseResult } from '@rivm-loculus-tools/common-frontend/models/metadata.models';
import { SearchBar } from '@rivm-loculus-tools/common-frontend/components/ui/SearchBar';

import { phylogenyViewerStore } from '../../../stores/phylogenyViewerStore';

import { PhylogenyViewerSearchBar } from './PhylogenyViewerSearchBar';

vi.mock('@rivm-loculus-tools/common-frontend/components/ui/SearchBar', () => ({
  ['SearchBar']: vi.fn(() => null),
}));

const fasta: FastaParseResult = {
  expectedLength: 3,
  isAligned: true,
  sequences: [
    {
      accessionVersion: 'A',
      header: 'A',
      id: 'A',
      length: 3,
      sequence: 'AAA',
    },
    {
      accessionVersion: 'B',
      header: 'B',
      id: 'B',
      length: 3,
      sequence: 'CCC',
    },
  ],
};

const metadata: MetadataParseResult = {
  columns: ['id', 'host'],
  records: [
    { host: 'human', id: 'A' },
    { host: 'avian', id: 'B' },
  ],
  recordsByAccession: {},
  recordsByColumn: {},
  recordsBySampleId: {},
};

const getSearchBarProps = () => {
  const props = vi.mocked(SearchBar).mock.lastCall?.[0];
  if (!props) {
    throw new Error('SearchBar was not rendered');
  }
  return props;
};

describe('PhylogenyViewerSearchBar', () => {
  beforeEach(() => {
    phylogenyViewerStore.setState(phylogenyViewerStore.getInitialState(), true);
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('passes query and highlight count to the common search bar and applies query changes', () => {
    phylogenyViewerStore.setState({
      highlightedIds: ['A', 'B'],
      parsedFasta: fasta,
      parsedMetadata: metadata,
      searchQuery: 'initial',
    });
    render(
      <PhylogenyViewerSearchBar />,
    );

    expect(getSearchBarProps()).toMatchObject({
      numResults: 2,
      searchQuery: 'initial',
    });

    act(() => getSearchBarProps().onSearchQueryChange('avian'));
    expect(phylogenyViewerStore.getState()).toMatchObject({
      highlightedIds: ['B'],
      searchQuery: 'avian',
    });
    expect(getSearchBarProps()).toMatchObject({
      numResults: 1,
      searchQuery: 'avian',
    });

    act(() => getSearchBarProps().onSearchQueryChange(''));
    expect(phylogenyViewerStore.getState()).toMatchObject({
      highlightedIds: [],
      searchQuery: '',
    });
    expect(getSearchBarProps().numResults).toBe(0);
  });
});
