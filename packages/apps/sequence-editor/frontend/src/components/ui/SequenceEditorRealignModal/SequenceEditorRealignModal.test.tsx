import 'reflect-metadata';
import {
  cleanup,
  fireEvent,
  render,
  screen,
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
import { container } from 'tsyringe';

import { SequenceEditorEventBusService } from '../../../classes/services/SequenceEditorEventBusService';

import { SequenceEditorRealignModal } from './SequenceEditorRealignModal';

vi.mock('@gen-epix/ui-core-components/hoc/withDialog', () => ({
  withDialog: (content: unknown) => content,
}));

const getCancelAction = (actions: DialogAction[]) => {
  const action = actions.find((candidate) => (
    !isValidElement(candidate) &&
    typeof candidate === 'object' &&
    candidate !== null &&
    'label' in candidate &&
    candidate.label === 'Cancel'
  ));

  if (!action || isValidElement(action) || !('onClick' in action) || !('label' in action)) {
    throw new Error('Expected the cancel dialog action.');
  }
  return action;
};

describe('SequenceEditorRealignModal', () => {
  let removeCancelListener: (() => void) | undefined;

  afterEach(() => {
    cleanup();
    removeCancelListener?.();
    removeCancelListener = undefined;
  });

  it('shows progress and emits a cancel event from its dialog action', () => {
    const eventBus = container.resolve(SequenceEditorEventBusService);
    const onCancel = vi.fn();
    removeCancelListener = eventBus.addEventListener('onCancelRealign', onCancel);
    let actions: DialogAction[] = [];
    const onActionsChange = vi.fn<(nextActions: DialogAction[]) => void>((nextActions) => {
      actions = nextActions;
    });

    render(
      <SequenceEditorRealignModal
        onActionsChange={onActionsChange}
      />,
    );

    expect(screen.getByText(/alignment in progress using MAFFT/)).toBeTruthy();

    const cancelAction = getCancelAction(actions);
    render(
      <button onClick={cancelAction.onClick}>
        {cancelAction.label}
      </button>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('renders when the dialog action callback is not provided', () => {
    render(
      <SequenceEditorRealignModal />,
    );

    expect(screen.getByText(/alignment in progress using MAFFT/)).toBeTruthy();
  });
});
