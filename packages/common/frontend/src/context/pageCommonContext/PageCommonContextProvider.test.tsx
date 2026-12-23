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
} from 'vitest';
import {
  use,
  useCallback,
} from 'react';

import { PageCommonContext } from './PageCommonContext';
import { PageCommonContextProvider } from './PageCommonContextProvider';

const ContextProbe = () => {
  const context = use(PageCommonContext);
  const onClick = useCallback(() => context.setIsDrawerOpen(!context.isDrawerOpen), [context]);

  return (
    <button
      aria-expanded={context.isDrawerOpen}
      data-app-bar-height={context.appBarHeight}
      data-drawer-id={context.drawerContainerId}
      onClick={onClick}
    >
      {context.isNoInteraction ? 'locked' : 'interactive'}
    </button>
  );
};

describe('PageCommonContextProvider', () => {
  afterEach(() => {
    cleanup();
  });

  it('provides config, generated drawer IDs, and interactive state setters', () => {
    render(
      <PageCommonContextProvider appBarHeight={72}>
        <ContextProbe />
      </PageCommonContextProvider>,
    );

    const probe = screen.getByRole('button', { name: 'interactive' });
    expect(probe.getAttribute('aria-expanded')).toBe('false');
    expect(probe.getAttribute('data-app-bar-height')).toBe('72');
    expect(probe.getAttribute('data-drawer-id')).toBeTruthy();

    fireEvent.click(probe);

    expect(screen.getByRole('button', { name: 'interactive' }).getAttribute('aria-expanded')).toBe('true');
  });
});
