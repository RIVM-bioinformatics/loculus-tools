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
  vi,
} from 'vitest';

import { GenericErrorMessage } from './GenericErrorMessage';

vi.mock('i18next', () => ({
  t: (strings: TemplateStringsArray) => strings[0] ?? '',
}));

describe('GenericErrorMessage', () => {
  afterEach(() => {
    cleanup();
  });

  it('displays an Error message and its stack', () => {
    const error = new Error('Request failed');

    render(
      <GenericErrorMessage error={error} />,
    );

    expect(screen.getByText('Request failed')).toBeTruthy();
    expect(error.stack).toBeTruthy();
    expect(document.body.textContent?.includes(error.stack ?? '')).toBe(true);
  });

  it('uses the generic message for non-Error values', () => {
    render(
      <GenericErrorMessage error={'request failed'} />,
    );

    expect(screen.getByText('An unexpected error occurred.')).toBeTruthy();
  });
});
