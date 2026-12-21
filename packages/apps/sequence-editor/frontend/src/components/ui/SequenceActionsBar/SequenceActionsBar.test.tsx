import 'reflect-metadata';
import {
  act,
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
} from 'vitest';

import { READING_MODE } from '../../../models/editor.models';
import { sequenceEditorStore } from '../../../stores/sequenceEditorStore';

import { SequenceActionsBar } from './SequenceActionsBar';

describe('SequenceActionsBar', () => {
  beforeEach(() => {
    sequenceEditorStore.setState(sequenceEditorStore.getInitialState(), true);
  });

  afterEach(() => {
    cleanup();
  });

  it('changes reading mode and selects each reading frame', () => {
    render(
      <SequenceActionsBar />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Amino acids' }));
    expect(sequenceEditorStore.getState().readingMode).toBe(READING_MODE.AMINO_ACIDS);
    expect(screen.getByText('Reading frame')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '1' }));
    expect(sequenceEditorStore.getState().readingFrame).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(sequenceEditorStore.getState().readingFrame).toBe(2);
    fireEvent.click(screen.getByRole('button', { name: '3' }));
    expect(sequenceEditorStore.getState().readingFrame).toBe(3);

    fireEvent.click(screen.getByRole('button', { name: 'Nucleotide + Amino acids' }));
    expect(sequenceEditorStore.getState().readingMode).toBe(READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS);
  });

  it('toggles difference highlighting only in supported modes', () => {
    render(
      <SequenceActionsBar />,
    );

    const differenceButton = screen.getByRole('button', { name: 'Show differences' });
    fireEvent.click(differenceButton);
    expect(sequenceEditorStore.getState().isDiffHighlightingEnabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Nucleotide + Amino acids' }));
    expect(screen.queryByRole('button', { name: 'Show differences' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Nucleotide' }));
    expect(sequenceEditorStore.getState().readingMode).toBe(READING_MODE.NUCLEOTIDE);
    expect(screen.getByRole('button', { name: 'Show differences' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Nucleotide + Amino acids' }));
    expect(screen.queryByRole('button', { name: 'Show differences' })).toBeNull();

    act(() => sequenceEditorStore.getState().setReadingMode(READING_MODE.AMINO_ACIDS_CONDENSED));
    expect(screen.getByRole('button', { name: 'Show differences' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Amino acids (condensed)' }).hasAttribute('disabled')).toBe(true);
  });
});
