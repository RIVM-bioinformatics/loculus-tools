import {
  cleanup,
  render,
} from '@testing-library/react';
import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { ErrorPage } from './ErrorPage';

const mocks = vi.hoisted(() => ({
  pageCommon: vi.fn<(props: { children?: unknown; isNoInteraction?: boolean; title?: string }) => null>(() => null),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (strings: TemplateStringsArray) => strings[0] ?? '' }),
}));

vi.mock('../../components/ui/PageCommon', () => ({
  ['PageCommon']: mocks.pageCommon,
}));

describe('ErrorPage', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders the error message inside a non-interactive common page', () => {
    const error = new Error('Data could not be loaded');

    render(
      <ErrorPage error={error} />,
    );

    expect(mocks.pageCommon.mock.lastCall?.[0]).toMatchObject({
      children: { props: { error } },
      isNoInteraction: true,
      title: 'Error',
    });
  });

  it('supports rendering without an error object', () => {
    render(
      <ErrorPage />,
    );

    expect(mocks.pageCommon.mock.lastCall?.[0].children).toMatchObject({
      props: { error: undefined },
    });
  });
});
