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
import { SearchBar } from '@rivm-loculus-tools/common-frontend/components/ui/SearchBar';
import type { SearchBarProps } from '@rivm-loculus-tools/common-frontend/components/ui/SearchBar';
import { container } from 'tsyringe';

import { SequenceEditorEventBusService } from '../../../classes/services/SequenceEditorEventBusService';
import { MATRIX_TYPE } from '../../../models/editor.models';
import { sequenceEditorStore } from '../../../stores/sequenceEditorStore';

import { SequenceEditorSearchBar } from './SequenceEditorSearchBar';

vi.mock('@rivm-loculus-tools/common-frontend/components/ui/SearchBar', () => ({
  ['SearchBar']: vi.fn(() => null),
}));

const getSearchBarProps = (): SearchBarProps => {
  const props = vi.mocked(SearchBar).mock.lastCall?.[0];
  if (!props) {
    throw new Error('SearchBar was not rendered');
  }
  return props;
};

describe('SequenceEditorSearchBar', () => {
  beforeEach(() => {
    sequenceEditorStore.setState(sequenceEditorStore.getInitialState(), true);
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('reflects search state, emits queries, and applies highlighted-result changes', () => {
    const eventBus = container.resolve(SequenceEditorEventBusService);
    const searchListener = vi.fn();
    eventBus.addEventListener('onSearch', searchListener);
    sequenceEditorStore.getState().setSearchResult({
      num_matches: 2,
      positions: [
        { col: 0, matrix_type: MATRIX_TYPE.NUCLEOTIDE, row: 0 },
        { col: 2, matrix_type: MATRIX_TYPE.NUCLEOTIDE, row: 0 },
      ],
      query: 'A',
      truncated: false,
    });
    sequenceEditorStore.getState().setSearchQuery('A');

    render(
      <SequenceEditorSearchBar />,
    );

    expect(getSearchBarProps()).toMatchObject({
      allowNavigation: true,
      highlightedIndex: null,
      numResults: 2,
      searchQuery: 'A',
      truncated: false,
    });

    act(() => getSearchBarProps().onSearchQueryChange('G'));
    expect(sequenceEditorStore.getState().searchQuery).toBe('G');
    expect(searchListener).toHaveBeenCalledExactlyOnceWith('G');
    expect(getSearchBarProps().searchQuery).toBe('G');

    act(() => getSearchBarProps().onHighlightedIndexChange?.(1));
    expect(sequenceEditorStore.getState().searchResultHighlightedIndex).toBe(1);
    expect(getSearchBarProps().highlightedIndex).toBe(1);
  });
});
