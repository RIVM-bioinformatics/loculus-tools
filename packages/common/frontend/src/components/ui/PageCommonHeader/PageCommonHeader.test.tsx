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

import { PageCommonContext } from '../../../context/pageCommonContext';
import type { PageCommonContextData } from '../../../context/pageCommonContext/PageCommonContext';

import { PageCommonHeader } from './PageCommonHeader';

describe('PageCommonHeader', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders configured content and toggles the drawer', () => {
    const setIsDrawerOpen = vi.fn();
    const context: PageCommonContextData = {
      afterAppBarComponent: (
        <span>
          {'After header'}
        </span>
      ),
      afterAppBarRightComponent: (
        <span>
          {'Trailing action'}
        </span>
      ),
      appBarHeight: 64,
      appBarIcon: (
        <span>
          {'Brand icon'}
        </span>
      ),
      beforeAppBarComponent: (
        <span>
          {'Before header'}
        </span>
      ),
      beforeAppBarRightComponent: (
        <span>
          {'Leading action'}
        </span>
      ),
      drawerButtonId: 'drawer-button',
      drawerContainerId: 'drawer-container',
      isDrawerOpen: false,
      isNoInteraction: false,
      setIsDrawerOpen,
      setIsNoInteraction: vi.fn(),
    };

    render(
      <PageCommonContext value={context}>
        <PageCommonHeader
          centerComponent={(
            <span>
              {'Centered content'}
            </span>
          )}
          rightComponent={(
            <span>
              {'Right content'}
            </span>
          )}
          title={'Page title'}
        />
      </PageCommonContext>,
    );

    expect(screen.getByText('Page title')).toBeTruthy();
    expect(screen.getByText('Brand icon')).toBeTruthy();
    expect(screen.getByText('Before header')).toBeTruthy();
    expect(screen.getByText('After header')).toBeTruthy();
    expect(screen.getByText('Centered content')).toBeTruthy();
    expect(screen.getByText('Leading action')).toBeTruthy();
    expect(screen.getByText('Right content')).toBeTruthy();
    expect(screen.getByText('Trailing action')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'open drawer' }));

    expect(setIsDrawerOpen).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('hides interaction controls when interaction is disabled', () => {
    const context: PageCommonContextData = {
      drawerButtonId: 'drawer-button',
      drawerContainerId: 'drawer-container',
      isDrawerOpen: false,
      isNoInteraction: true,
      setIsDrawerOpen: vi.fn(),
      setIsNoInteraction: vi.fn(),
    };

    render(
      <PageCommonContext value={context}>
        <PageCommonHeader
          centerComponent={(
            <span>
              {'Centered content'}
            </span>
          )}
          rightComponent={(
            <span>
              {'Right content'}
            </span>
          )}
          title={'Page title'}
        />
      </PageCommonContext>,
    );

    expect(screen.getByText('Page title')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'open drawer' })).toBeNull();
    expect(screen.queryByText('Centered content')).toBeNull();
    expect(screen.queryByText('Right content')).toBeNull();
  });
});
