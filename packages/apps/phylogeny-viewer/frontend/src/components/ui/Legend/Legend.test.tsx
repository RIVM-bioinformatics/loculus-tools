import 'reflect-metadata';
import {
  act,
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

import type { ColorMap } from '../../../models/color.models';
import { phylogenyViewerStore } from '../../../stores/phylogenyViewerStore';

import { Legend } from './Legend';

describe('Legend', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders the field name, category labels, and counts including zero', () => {
    const colorMap: ColorMap = {
      '': {
        color: '#654321',
        count: 0,
        isMissing: true,
      },
      ['Europe']: {
        color: '#123456',
        count: 3,
        isMissing: false,
      },
    };
    act(() => phylogenyViewerStore.setState({ colorByField: 'country', colorMap }));

    render(
      <Legend />,
    );

    expect(screen.getByText('Legend (country)')).toBeTruthy();
    expect(screen.getByText('Europe')).toBeTruthy();
    expect(screen.getByText('<missing>')).toBeTruthy();
    expect(screen.getByText('(3)')).toBeTruthy();
    expect(screen.getByText('(0)')).toBeTruthy();
  });

  it('renders the heading and no category rows for an empty color map', () => {
    act(() => phylogenyViewerStore.setState({ colorByField: null, colorMap: {} }));

    render(
      <Legend />,
    );

    expect(screen.getByText('Legend (null)')).toBeTruthy();
    expect(screen.queryByText('<missing>')).toBeNull();
  });
});
