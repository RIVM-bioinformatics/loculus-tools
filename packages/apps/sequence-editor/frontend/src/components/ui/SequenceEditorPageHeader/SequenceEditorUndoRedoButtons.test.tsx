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
import { container } from 'tsyringe';

import { SequenceEditorEventBusService } from '../../../classes/services/SequenceEditorEventBusService';
import { sequenceEditorStore } from '../../../stores/sequenceEditorStore';

import { SequenceEditorUndoRedoButtons } from './SequenceEditorUndoRedoButtons';

describe('SequenceEditorUndoRedoButtons', () => {
  beforeEach(() => {
    sequenceEditorStore.setState(sequenceEditorStore.getInitialState(), true);
  });

  afterEach(() => {
    cleanup();
  });

  it('disables unavailable actions and emits undo and redo requests when enabled', () => {
    const eventBus = container.resolve(SequenceEditorEventBusService);
    const undoListener = vi.fn();
    const redoListener = vi.fn();
    eventBus.addEventListener('onUndo', undoListener);
    eventBus.addEventListener('onRedo', redoListener);
    sequenceEditorStore.getState().setEngineMeta({
      alignmentWidth: 4,
      redoDepth: 0,
      revision: 1,
      sequenceCount: 1,
      undoDepth: 0,
    });

    const { rerender } = render(
      <SequenceEditorUndoRedoButtons />,
    );
    const undoButton = screen.getByRole('button', { name: 'Undo last action' });
    const redoButton = screen.getByRole('button', { name: 'Redo last action' });

    expect(undoButton.hasAttribute('disabled')).toBe(true);
    expect(redoButton.hasAttribute('disabled')).toBe(true);

    sequenceEditorStore.getState().setEngineMeta({
      alignmentWidth: 4,
      redoDepth: 1,
      revision: 2,
      sequenceCount: 1,
      undoDepth: 2,
    });
    rerender(
      <SequenceEditorUndoRedoButtons />,
    );

    fireEvent.click(undoButton);
    fireEvent.click(redoButton);
    expect(undoListener).toHaveBeenCalledOnce();
    expect(redoListener).toHaveBeenCalledOnce();
  });
});
