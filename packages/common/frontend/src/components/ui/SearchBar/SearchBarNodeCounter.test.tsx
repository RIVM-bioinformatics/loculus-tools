import {
  cleanup,
  render,
  screen,
} from '@testing-library/react';
import {
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';

import { SearchBarNodeCounter } from './SearchBarNodeCounter';

describe('SearchBarNodeCounter', () => {
  afterEach(() => {
    cleanup();
  });

  it.each([undefined, Number.NaN])('renders nothing for unavailable counts: %s', (numResults) => {
    const { container } = render(
      <SearchBarNodeCounter numResults={numResults} />,
    );

    expect(container.firstChild).toBeNull();
  });

  it.each([
    [0, '0 nodes'],
    [1, '1 node'],
    [5, '5 nodes'],
  ])('labels a count of %i', (numResults, label) => {
    render(
      <SearchBarNodeCounter numResults={numResults} />,
    );

    expect(screen.getByText(label)).toBeTruthy();
  });
});
