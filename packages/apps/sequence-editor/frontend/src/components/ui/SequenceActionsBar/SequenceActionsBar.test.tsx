import 'reflect-metadata';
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

  it('calls the pre-change handler before updating the reading mode', () => {
    const onBeforeReadingModeChange = vi.fn(() => {
      expect(sequenceEditorStore.getState().readingMode).toBe(READING_MODE.NUCLEOTIDE);
    });
    render(
      <SequenceActionsBar onBeforeReadingModeChange={onBeforeReadingModeChange} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Amino acids' }));

    expect(onBeforeReadingModeChange).toHaveBeenCalledWith(READING_MODE.AMINO_ACIDS);
    expect(sequenceEditorStore.getState().readingMode).toBe(READING_MODE.AMINO_ACIDS);
  });

  it('toggles difference highlighting in every reading mode', () => {
    render(
      <SequenceActionsBar />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Show differences' }));
    expect(sequenceEditorStore.getState().isDiffHighlightingEnabled).toBe(true);

    const readingModes = [
      ['Nucleotide', READING_MODE.NUCLEOTIDE],
      ['Nucleotide + Amino acids', READING_MODE.NUCLEOTIDE_PLUS_AMINO_ACIDS],
      ['Amino acids', READING_MODE.AMINO_ACIDS],
      ['Amino acids (condensed)', READING_MODE.AMINO_ACIDS_CONDENSED],
    ] as const;
    readingModes.forEach(([label, mode]) => {
      fireEvent.click(screen.getByRole('button', { name: label }));
      expect(sequenceEditorStore.getState().readingMode).toBe(mode);
      expect(screen.getByRole('button', { name: 'Show differences' })).toBeTruthy();
      expect(sequenceEditorStore.getState().isDiffHighlightingEnabled).toBe(true);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Show differences' }));
    expect(sequenceEditorStore.getState().isDiffHighlightingEnabled).toBe(false);
  });
});
