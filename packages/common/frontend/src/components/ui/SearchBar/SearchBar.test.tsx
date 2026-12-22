import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { SearchBar } from './SearchBar';

describe('SearchBar', () => {
  afterEach(() => {
    cleanup();
  });

  it('updates the query and shows no-results feedback', () => {
    const onSearchQueryChange = vi.fn();
    render(
      <SearchBar
        numResults={0}
        onSearchQueryChange={onSearchQueryChange}
        searchQuery={'needle'}
      />,
    );

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), {
      target: { value: 'next' },
    });

    expect(onSearchQueryChange).toHaveBeenCalledExactlyOnceWith('next');
    expect(screen.getByRole('status').textContent).toBe('No results');
  });

  it('wraps result navigation and focuses the next-result button on Enter', () => {
    const onHighlightedIndexChange = vi.fn();
    render(
      <SearchBar
        allowNavigation
        highlightedIndex={0}
        numResults={3}
        onHighlightedIndexChange={onHighlightedIndexChange}
        onSearchQueryChange={vi.fn()}
        searchQuery={'A'}
        truncated
      />,
    );

    expect(screen.getByRole('status').textContent).toBe('1/3+ results');
    fireEvent.click(screen.getByRole('button', { name: 'Goto previous search result' }));
    expect(onHighlightedIndexChange).toHaveBeenLastCalledWith(2);
    fireEvent.click(screen.getByRole('button', { name: 'Goto next search result' }));
    expect(onHighlightedIndexChange).toHaveBeenLastCalledWith(1);

    fireEvent.keyDown(screen.getByRole('searchbox', { name: 'Search' }), { key: 'Enter' });
    expect(onHighlightedIndexChange).toHaveBeenLastCalledWith(0);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Goto next search result' }));
  });

  it('clears the query and returns focus to the search input', () => {
    const onSearchQueryChange = vi.fn();
    render(
      <SearchBar
        onSearchQueryChange={onSearchQueryChange}
        searchQuery={'query'}
      />,
    );
    const input = screen.getByRole('searchbox', { name: 'Search' });

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    expect(onSearchQueryChange).toHaveBeenCalledExactlyOnceWith('');
    expect(document.activeElement).toBe(input);
  });

  it('does not navigate on Enter when there are no results', () => {
    const onHighlightedIndexChange = vi.fn();
    render(
      <SearchBar
        allowNavigation
        numResults={0}
        onHighlightedIndexChange={onHighlightedIndexChange}
        onSearchQueryChange={vi.fn()}
        searchQuery={'missing'}
      />,
    );

    fireEvent.keyDown(screen.getByRole('searchbox', { name: 'Search' }), { key: 'Enter' });

    expect(onHighlightedIndexChange).not.toHaveBeenCalled();
  });
});
