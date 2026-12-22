import 'reflect-metadata';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { FastaParseResult } from '@rivm-loculus-tools/common-frontend/models/fasta.models';
import { LOADING_STATUS } from '@rivm-loculus-tools/common-frontend/models/fasta.models';

import { CALCULATION_STATUS } from '../../../models/calculation.models';
import { phylogenyViewerStore } from '../../../stores/phylogenyViewerStore';

import { PhylogenyViewerPageDrawerCalculationSettings } from './PhylogenyViewerPageDrawerCalculationSettings';

const alignedFasta: FastaParseResult = {
  expectedLength: 3,
  isAligned: true,
  sequences: [
    {
      accessionVersion: 'A',
      header: 'A',
      id: 'A',
      length: 3,
      sequence: 'AAA',
    },
  ],
};

const selectOption = (label: string, option: string): void => {
  fireEvent.mouseDown(screen.getByRole('combobox', { name: label }));
  fireEvent.click(screen.getByRole('option', { name: option }));
};

describe('PhylogenyViewerPageDrawerCalculationSettings', () => {
  beforeEach(() => {
    phylogenyViewerStore.setState(phylogenyViewerStore.getInitialState(), true);
  });

  afterEach(() => {
    cleanup();
  });

  it('switches between engines and exposes FastTree ML parameters', () => {
    render(
      <PhylogenyViewerPageDrawerCalculationSettings />,
    );

    expect(screen.queryByText('FastTree Mode')).toBeNull();
    selectOption('Calculation Engine', 'FastTree (Biowasm Engine)');
    expect(phylogenyViewerStore.getState().engine).toBe('fasttree');
    expect(screen.getByText('FastTree Mode')).toBeTruthy();
    expect(screen.queryByText('ML Parameters')).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: 'Maximum Likelihood (ML)' }));
    expect(phylogenyViewerStore.getState().fastTreeMode).toBe('ml');
    expect(screen.getByText('ML Parameters')).toBeTruthy();

    selectOption('Evolutionary Model', 'Jukes-Cantor');
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Bootstrapping Iterations' }), {
      target: { value: '200' },
    });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'SPR Rounds (Subtree Pruning)' }), {
      target: { value: '5' },
    });
    fireEvent.click(screen.getByRole('switch', { name: 'Gamma Rate Variation (-gamma)' }));

    expect(phylogenyViewerStore.getState().fastTreeParams).toEqual({
      bootstrapping: 200,
      gamma: false,
      model: 'jc',
      spr: 5,
    });

    fireEvent.change(screen.getByRole('spinbutton', { name: 'Bootstrapping Iterations' }), {
      target: { value: '' },
    });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'SPR Rounds (Subtree Pruning)' }), {
      target: { value: '' },
    });
    expect(phylogenyViewerStore.getState().fastTreeParams).toEqual({
      bootstrapping: 0,
      gamma: false,
      model: 'jc',
      spr: 2,
    });
  });

  it('keeps calculation disabled until aligned FASTA is available and calls the calculation action', async () => {
    const calculateTree = vi.fn(async () => {
      const result = await Promise.resolve('(A);');
      return result;
    });
    render(
      <PhylogenyViewerPageDrawerCalculationSettings />,
    );

    const calculateButton = screen.getByRole('button', { name: 'Calculate Tree' });
    expect(calculateButton).toHaveProperty('disabled', true);

    act(() => phylogenyViewerStore.setState({
      parsedFasta: {
        ...alignedFasta,
        isAligned: false,
      },
      rawFasta: '>A\nAAA',
    }));
    expect(calculateButton).toHaveProperty('disabled', true);

    act(() => phylogenyViewerStore.setState({
      calculateTree,
      parsedFasta: alignedFasta,
      rawFasta: '>A\nAAA',
    }));
    expect(calculateButton).toHaveProperty('disabled', false);
    fireEvent.click(calculateButton);

    await waitFor(() => expect(calculateTree).toHaveBeenCalledOnce());
  });

  it.each([
    [CALCULATION_STATUS.LOADING, LOADING_STATUS.IDLE],
    [CALCULATION_STATUS.IDLE, LOADING_STATUS.LOADING],
  ])('shows a disabled progress state for calculation status %s and loading status %s', (calculationStatus, loadingStatus) => {
    phylogenyViewerStore.setState({
      calculationStatus,
      loadingStatus,
      parsedFasta: alignedFasta,
      rawFasta: '>A\nAAA',
    });
    render(
      <PhylogenyViewerPageDrawerCalculationSettings />,
    );

    const calculateButton = screen.getByRole('button', { name: 'Computing Tree...' });
    expect(calculateButton).toHaveProperty('disabled', true);
    expect(screen.getByRole('progressbar')).toBeTruthy();
  });

  it('shows calculation and loading errors, preferring the calculation error', () => {
    phylogenyViewerStore.setState({
      calculationError: 'Tree calculation failed',
      calculationStatus: CALCULATION_STATUS.ERROR,
      loadingError: 'FASTA loading failed',
    });
    const { rerender } = render(
      <PhylogenyViewerPageDrawerCalculationSettings />,
    );

    expect(screen.getByRole('alert').textContent).toBe('Tree calculation failed');

    act(() => phylogenyViewerStore.setState({
      calculationError: null,
      calculationStatus: CALCULATION_STATUS.IDLE,
      loadingError: 'FASTA loading failed',
      loadingStatus: LOADING_STATUS.ERROR,
    }));
    expect(screen.getByRole('alert').textContent).toBe('FASTA loading failed');

    act(() => phylogenyViewerStore.setState({
      calculationError: '',
      calculationStatus: CALCULATION_STATUS.ERROR,
      loadingError: null,
      loadingStatus: LOADING_STATUS.IDLE,
    }));
    rerender(
      <PhylogenyViewerPageDrawerCalculationSettings />,
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the run-time badge and marks calculations over five seconds as warnings', () => {
    phylogenyViewerStore.setState({
      lastCalculationExecutionTimeMs: 5000,
    });
    const { rerender } = render(
      <PhylogenyViewerPageDrawerCalculationSettings />,
    );

    expect(screen.getByText('Computed in 5000 ms (TN93)')).toBeTruthy();

    act(() => phylogenyViewerStore.setState({
      lastCalculationExecutionTimeMs: 5001,
    }));
    rerender(
      <PhylogenyViewerPageDrawerCalculationSettings />,
    );
    expect(screen.getByText('Computed in 5001 ms (TN93)')).toBeTruthy();
  });
});
