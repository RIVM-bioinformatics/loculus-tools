import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  use,
  useCallback,
} from 'react';

import { PageCommonContextProvider } from '../../../context/pageCommonContext';
import { PageCommonContext } from '../../../context/pageCommonContext/PageCommonContext';

import { PageCommon } from './PageCommon';

const mocks = vi.hoisted(() => ({
  useConfig: vi.fn(),
}));

vi.mock('../../../hooks/useConfig', () => ({
  useConfig: mocks.useConfig,
}));

const HeaderProbe = () => {
  const { drawerButtonId, isDrawerOpen, setIsDrawerOpen } = use(PageCommonContext);
  const onOpenDrawer = useCallback(() => setIsDrawerOpen(true), [setIsDrawerOpen]);

  return (
    <button
      aria-expanded={isDrawerOpen}
      id={drawerButtonId}
      onClick={onOpenDrawer}
    >
      {'Open drawer'}
    </button>
  );
};

describe('PageCommon', () => {
  beforeEach(() => {
    mocks.useConfig.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders configured regions and closes a focused drawer on Escape', () => {
    mocks.useConfig.mockReturnValue({
      applicationName: 'Common frontend',
      drawerComponent: () => (
        <button>
          {'Drawer action'}
        </button>
      ),
      headerComponent: HeaderProbe,
    });

    render(
      <PageCommonContextProvider>
        <PageCommon title={'Page title'}>
          <p>
            {'Page content'}
          </p>
        </PageCommon>
      </PageCommonContextProvider>,
    );

    const headerButton = screen.getByRole('button', { name: 'Open drawer' });
    const drawerButton = screen.getByRole('button', { name: 'Drawer action' });
    expect(screen.getByRole('main').textContent).toBe('Page content');
    expect(document.title).toBe('Common frontend - Page title');

    fireEvent.click(headerButton);
    expect(headerButton.getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(screen.getByRole('main'));
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(headerButton.getAttribute('aria-expanded')).toBe('true');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(headerButton.getAttribute('aria-expanded')).toBe('true');

    drawerButton.focus();
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(headerButton.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(headerButton);
  });

  it('renders the page without optional header or drawer components', () => {
    mocks.useConfig.mockReturnValue({ applicationName: 'Common frontend' });

    render(
      <PageCommonContextProvider>
        <PageCommon
          isNoInteraction
          title={'Standalone page'}
        >
          <p>
            {'Standalone content'}
          </p>
        </PageCommon>
      </PageCommonContextProvider>,
    );

    expect(screen.getByRole('main').textContent).toBe('Standalone content');
    expect(screen.queryByRole('button')).toBeNull();
    expect(document.title).toBe('Common frontend - Standalone page');
  });
});
