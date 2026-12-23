import 'reflect-metadata';
import {
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';
import {
  cleanup,
  renderHook,
} from '@testing-library/react';
import { container } from 'tsyringe';
import { createTheme } from '@mui/material/styles';

import { DependencyContainerUtil } from '../../utils/DependencyContainerUtil';

import { useUpdateDocumentTitle } from './useUpdateDocumentTitle';

describe('useUpdateDocumentTitle', () => {
  afterEach(() => {
    cleanup();
    container.reset();
  });

  it('updates the browser title when the page title changes', () => {
    DependencyContainerUtil.registerConfig({
      applicationName: 'Loculus tools',
      theme: createTheme(),
    });

    const { rerender } = renderHook(({ title }) => useUpdateDocumentTitle(title), {
      initialProps: { title: 'Sequences' },
    });

    expect(document.title).toBe('Loculus tools - Sequences');

    rerender({ title: 'Metadata' });

    expect(document.title).toBe('Loculus tools - Metadata');
  });
});
