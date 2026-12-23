import 'reflect-metadata';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { DialogAction } from '@gen-epix/ui-core-components/components/Dialog';
import { isValidElement } from 'react';
import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { FastaParseResult } from '@rivm-loculus-tools/common-frontend/models/fasta.models';

import { phylogenyViewerStore } from '../../../stores/phylogenyViewerStore';

import { AlignmentErrorDialog } from './AlignmentErrorDialog';

vi.mock('@gen-epix/ui-core-components/hoc/withDialog', () => ({
  withDialog: (content: unknown) => content,
}));

const createParsedFasta = (invalidSequences?: FastaParseResult['invalidSequences']): FastaParseResult => ({
  expectedLength: 4,
  isAligned: false,
  sequences: [],
  ...(invalidSequences === undefined ? {} : { invalidSequences }),
});

const getCloseAction = (actions: DialogAction[]) => {
  const action = actions.find((candidate) => (
    !isValidElement(candidate)
    && typeof candidate === 'object'
    && candidate !== null
    && 'label' in candidate
    && candidate.label === 'Close'
  ));

  if (!action || isValidElement(action) || !('onClick' in action) || !('label' in action)) {
    throw new Error('Expected the dialog close action to be registered.');
  }

  return action;
};

describe('AlignmentErrorDialog', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('does not render error content when no FASTA has been parsed', () => {
    act(() => phylogenyViewerStore.setState({ parsedFasta: null }));
    render(
      <AlignmentErrorDialog />,
    );

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['missing invalid sequence list', undefined],
    ['empty invalid sequence list', []],
  ])('shows the expected alignment length and omits the table for %s', (_description, invalidSequences) => {
    act(() => phylogenyViewerStore.setState({ parsedFasta: createParsedFasta(invalidSequences) }));

    render(
      <AlignmentErrorDialog />,
    );

    expect(screen.getByText(/Expected alignment length based on first sequence:/)).toBeTruthy();
    expect(screen.getByText(/4\s+bp/)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('lists at most 50 mismatches with signed length differences and exposes a close action', async () => {
    const invalidLengths = [7, 2];
    const invalidSequences = Array.from({ length: 51 }, (_, index) => ({
      id: `sequence-${index}`,
      length: invalidLengths[index] ?? 6,
    }));
    act(() => phylogenyViewerStore.setState({ parsedFasta: createParsedFasta(invalidSequences) }));
    const actions: DialogAction[] = [];
    const onActionsChange = vi.fn<(nextActions: DialogAction[]) => void>((nextActions) => {
      actions.push(...nextActions);
    });
    const onClose = vi.fn();

    render(
      <AlignmentErrorDialog
        onActionsChange={onActionsChange}
        onClose={onClose}
      />,
    );

    expect(screen.getByRole('alert').textContent).toContain('Tree calculation failed: Unaligned FASTA sequences');
    expect(screen.getByText(/Expected alignment length based on first sequence:/)).toBeTruthy();
    expect(screen.getByText('Sequences with mismatched length (51):')).toBeTruthy();
    expect(screen.getByText('+3')).toBeTruthy();
    expect(screen.getByText('-2')).toBeTruthy();
    expect(screen.getByText('sequence-49')).toBeTruthy();
    expect(screen.queryByText('sequence-50')).toBeNull();
    expect(screen.getAllByRole('row')).toHaveLength(51);
    await waitFor(() => expect(onActionsChange).toHaveBeenCalled());

    const closeAction = getCloseAction(actions);
    render(
      <button onClick={closeAction.onClick}>
        {closeAction.label}
      </button>,
    );
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    });

    expect(onClose).toHaveBeenCalledOnce();
  });

  it('allows the close action when no close callback is supplied', async () => {
    act(() => phylogenyViewerStore.setState({ parsedFasta: null }));
    const actions: DialogAction[] = [];
    const onActionsChange = vi.fn<(nextActions: DialogAction[]) => void>((nextActions) => {
      actions.push(...nextActions);
    });
    render(
      <AlignmentErrorDialog onActionsChange={onActionsChange} />,
    );
    await waitFor(() => expect(onActionsChange).toHaveBeenCalled());

    const closeAction = getCloseAction(actions);
    render(
      <button onClick={closeAction.onClick}>
        {closeAction.label}
      </button>,
    );

    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    });

    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
  });
});
