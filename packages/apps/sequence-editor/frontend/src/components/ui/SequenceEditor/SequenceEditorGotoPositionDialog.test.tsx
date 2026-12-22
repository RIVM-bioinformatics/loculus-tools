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

import { SequenceEditorGotoPositionDialog } from './SequenceEditorGotoPositionDialog';

vi.mock('@gen-epix/ui-core-components/hoc/withDialog', () => ({
  withDialog: (content: unknown) => content,
}));

const getDialogAction = (actions: DialogAction[], label: string) => {
  const action = actions.find((candidate) => (
    !isValidElement(candidate) &&
    typeof candidate === 'object' &&
    candidate !== null &&
    'label' in candidate &&
    candidate.label === label
  ));

  if (!action || isValidElement(action) || !('onClick' in action) || !('label' in action)) {
    throw new Error(`Expected the ${label} dialog action.`);
  }
  return action;
};

describe('SequenceEditorGotoPositionDialog', () => {
  afterEach(() => {
    cleanup();
  });

  it.each([
    ['empty input', '', null, null],
    ['column only', '8', 8, null],
    ['row only', ',5', null, 5],
    ['column and row', '8,5', 8, 5],
  ])('submits %s as coordinates', async (_description, value, expectedX, expectedY) => {
    let actions: DialogAction[] = [];
    const onActionsChange = vi.fn((nextActions: DialogAction[]) => {
      actions = nextActions;
    });
    const onGotoPosition = vi.fn();
    const onClose = vi.fn();

    render(
      <SequenceEditorGotoPositionDialog
        onActionsChange={onActionsChange}
        onClose={onClose}
        onGotoPosition={onGotoPosition}
      />,
    );

    const input = screen.getByRole('textbox', { name: 'Position' });
    expect(document.activeElement).toBe(input);
    if (value) {
      fireEvent.change(input, { target: { value } });
    }

    await waitFor(() => expect(onActionsChange).toHaveBeenCalled());
    const okAction = getDialogAction(actions, 'Ok');
    render(
      <button onClick={okAction.onClick}>
        {okAction.label}
      </button>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ok' }));

    expect(onGotoPosition).toHaveBeenCalledExactlyOnceWith(expectedX, expectedY);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('disables submission and ignores Enter for malformed coordinates', async () => {
    let actions: DialogAction[] = [];
    const onActionsChange = vi.fn((nextActions: DialogAction[]) => {
      actions = nextActions;
    });
    const onGotoPosition = vi.fn();
    const onClose = vi.fn();

    render(
      <SequenceEditorGotoPositionDialog
        onActionsChange={onActionsChange}
        onClose={onClose}
        onGotoPosition={onGotoPosition}
      />,
    );

    const input = screen.getByRole('textbox', { name: 'Position' });
    fireEvent.change(input, { target: { value: '1,,2' } });
    await waitFor(() => expect(getDialogAction(actions, 'Ok').disabled).toBe(true));

    fireEvent.keyDown(input, { key: 'Escape' });
    act(() => {
      fireEvent.keyDown(input, { key: 'Enter' });
    });

    expect(onGotoPosition).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('submits from Enter when optional dialog callbacks are omitted', () => {
    const onGotoPosition = vi.fn();

    render(
      <SequenceEditorGotoPositionDialog onGotoPosition={onGotoPosition} />,
    );

    const input = screen.getByRole('textbox', { name: 'Position' });
    fireEvent.change(input, { target: { value: '3,2' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onGotoPosition).toHaveBeenCalledExactlyOnceWith(3, 2);
  });
});
