import 'reflect-metadata';
import {
  cleanup,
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

import { sequenceEditorStore } from '../../../stores/sequenceEditorStore';

import { SequenceEditorStatusBar } from './SequenceEditorStatusBar';

describe('SequenceEditorStatusBar', () => {
  beforeEach(() => {
    sequenceEditorStore.setState(sequenceEditorStore.getInitialState(), true);
  });

  afterEach(() => {
    cleanup();
  });

  it('shows zeroed selection and alignment values when no data is loaded', () => {
    render(
      <SequenceEditorStatusBar />,
    );

    expect(screen.getByText('Pos: 0')).toBeTruthy();
    expect(screen.getByText('Selected seqs: 0')).toBeTruthy();
    expect(screen.getByText('Cols: 0')).toBeTruthy();
    expect(screen.getByText('Total selected chars: 0')).toBeTruthy();
    expect(screen.getByText('Alignment: 0 sequences, 0 positions')).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('shows selected-cell statistics, engine metadata, message, and realignment progress', () => {
    sequenceEditorStore.setState({
      engineMeta: {
        alignmentWidth: 8,
        redoDepth: 0,
        revision: 1,
        sequenceCount: 6,
        undoDepth: 1,
      },
      isRealigning: true,
      latestMessage: 'Realignment in progress',
      selection: {
        cells: {
          endCol: 5,
          endRow: 3,
          startCol: 2,
          startRow: 1,
        },
      },
    });

    render(
      <SequenceEditorStatusBar />,
    );

    expect(screen.getByText('Realignment in progress')).toBeTruthy();
    expect(screen.getByText('Pos: 3')).toBeTruthy();
    expect(screen.getByText('Selected seqs: 3')).toBeTruthy();
    expect(screen.getByText('Cols: 4')).toBeTruthy();
    expect(screen.getByText('Total selected chars: 12')).toBeTruthy();
    expect(screen.getByText('Alignment: 6 sequences, 8 positions')).toBeTruthy();
    expect(screen.getByRole('progressbar')).toBeTruthy();
  });
});
