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
import type { ReactNode } from 'react';

import { PageCommonContext } from '../../../context/pageCommonContext';
import type { PageCommonContextData } from '../../../context/pageCommonContext/PageCommonContext';

import { PageCommonDrawer } from './PageCommonDrawer';

type DrawerMockProps = {
  children: ReactNode;
} & Record<'ModalProps', { container: () => HTMLElement | null }>;

vi.mock('@mui/material', () => ({
  ['Drawer']: ({
    children,
    ['ModalProps']: modalProps,
  }: DrawerMockProps) => {
    modalProps.container();
    return (
      <div>
        {children}
      </div>
    );
  },
}));

describe('PageCommonDrawer', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('focuses the first drawer button when the drawer opens', () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    const context: PageCommonContextData = {
      drawerButtonId: 'drawer-button',
      drawerContainerId: 'drawer-container',
      isDrawerOpen: true,
      isNoInteraction: false,
      setIsDrawerOpen: () => undefined,
      setIsNoInteraction: () => undefined,
    };

    render(
      <div id={'drawer-container'}>
        <PageCommonContext value={context}>
          <PageCommonDrawer>
            <button>
              {'First drawer action'}
            </button>
          </PageCommonDrawer>
        </PageCommonContext>
      </div>,
    );

    const button = screen.getByRole('button', { name: 'First drawer action' });
    expect(focus).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(button);
  });

  it('does not move focus while the drawer is closed', () => {
    const context: PageCommonContextData = {
      drawerButtonId: 'drawer-button',
      drawerContainerId: 'drawer-container',
      isDrawerOpen: false,
      isNoInteraction: false,
      setIsDrawerOpen: () => undefined,
      setIsNoInteraction: () => undefined,
    };

    render(
      <div id={'drawer-container'}>
        <PageCommonContext value={context}>
          <PageCommonDrawer>
            <button>
              {'Drawer action'}
            </button>
          </PageCommonDrawer>
        </PageCommonContext>
      </div>,
    );

    expect(document.activeElement).not.toBe(screen.getByRole('button', { name: 'Drawer action' }));
  });

  it('does not focus a button when the drawer container is missing', () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    const context: PageCommonContextData = {
      drawerButtonId: 'drawer-button',
      drawerContainerId: 'missing-container',
      isDrawerOpen: true,
      isNoInteraction: false,
      setIsDrawerOpen: () => undefined,
      setIsNoInteraction: () => undefined,
    };

    render(
      <PageCommonContext value={context}>
        <PageCommonDrawer>
          <button>
            {'Drawer action'}
          </button>
        </PageCommonDrawer>
      </PageCommonContext>,
    );

    expect(focus).not.toHaveBeenCalled();
  });

  it('does not focus when the open drawer container has no button', () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    const context: PageCommonContextData = {
      drawerButtonId: 'drawer-button',
      drawerContainerId: 'drawer-container',
      isDrawerOpen: true,
      isNoInteraction: false,
      setIsDrawerOpen: () => undefined,
      setIsNoInteraction: () => undefined,
    };

    render(
      <div id={'drawer-container'}>
        <PageCommonContext value={context}>
          <PageCommonDrawer>
            <p>
              {'No focusable action'}
            </p>
          </PageCommonDrawer>
        </PageCommonContext>
      </div>,
    );

    expect(focus).not.toHaveBeenCalled();
  });
});
