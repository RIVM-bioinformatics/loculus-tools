import {
  cleanup,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';

import { I18nWrapper } from './I18nWrapper';

describe('I18nWrapper', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders children after i18next has initialized', async () => {
    render(
      <I18nWrapper>
        <p>
          {'Localized content'}
        </p>
      </I18nWrapper>,
    );

    expect(screen.queryByText('Localized content')).toBeNull();
    await waitFor(() => expect(screen.getByText('Localized content')).toBeTruthy());
  });
});
