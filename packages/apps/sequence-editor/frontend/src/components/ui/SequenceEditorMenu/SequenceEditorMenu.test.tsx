import 'reflect-metadata';
import {
  act,
  cleanup,
  render,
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
import { NestedDropdown } from '@gen-epix/ui-core-components/components/NestedMenu';

import { SequenceEditorEventBusService } from '../../../classes/services/SequenceEditorEventBusService';
import { sequenceEditorStore } from '../../../stores/sequenceEditorStore';

import { SequenceEditorMenu } from './SequenceEditorMenu';

vi.mock('@gen-epix/ui-core-components/components/NestedMenu', () => ({
  ['NestedDropdown']: vi.fn(() => null),
}));

describe('SequenceEditorMenu', () => {
  beforeEach(() => {
    sequenceEditorStore.setState(sequenceEditorStore.getInitialState(), true);
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('builds menu actions, updates the reference row, and publishes event-driven actions', () => {
    const eventBus = container.resolve(SequenceEditorEventBusService);
    const deselectListener = vi.fn();
    const realignListener = vi.fn();
    const undoListener = vi.fn();
    eventBus.addEventListener('onDeselect', deselectListener);
    eventBus.addEventListener('onRealign', realignListener);
    eventBus.addEventListener('onUndo', undoListener);

    render(
      <SequenceEditorMenu />,
    );

    const menus = vi.mocked(NestedDropdown).mock.calls.map(([props]) => props.menuItemsData);
    expect(menus.map((menu) => menu?.label)).toEqual(['Edit', 'Selection', 'View', 'Align']);
    const selectionMenu = menus.find((menu) => menu?.label === 'Selection');
    const editMenu = menus.find((menu) => menu?.label === 'Edit');
    const alignMenu = menus.find((menu) => menu?.label === 'Align');
    if (!selectionMenu || !editMenu || !alignMenu) {
      throw new Error('Expected editor menu sections were not rendered');
    }

    const setReferenceItem = selectionMenu.items?.find((item) => item?.label === 'Set as reference');
    expect(setReferenceItem?.disabled).toBe(true);

    const deselectItem = selectionMenu.items?.find((item) => item?.label === 'Deselect');
    const undoItem = editMenu.items?.find((item) => item?.label === 'Undo');
    const realignItem = alignMenu.items?.find((item) => item?.label === 'Re-align all sequences');
    expect(deselectItem?.rightIcon).toBeTruthy();
    deselectItem?.callback?.();
    undoItem?.callback?.();
    realignItem?.callback?.();

    expect(deselectListener).toHaveBeenCalledOnce();
    expect(undoListener).toHaveBeenCalledOnce();
    expect(realignListener).toHaveBeenCalledOnce();

    vi.mocked(NestedDropdown).mockClear();
    act(() => sequenceEditorStore.getState().setSelection({ rows: [3] }));
    const updatedSelectionMenu = vi.mocked(NestedDropdown).mock.calls[1]?.[0].menuItemsData;
    const updatedReferenceItem = updatedSelectionMenu?.items?.find((item) => item?.label === 'Set as reference');
    expect(updatedReferenceItem?.disabled).toBe(false);
    updatedReferenceItem?.callback?.();
    expect(sequenceEditorStore.getState().diffHighlightingReferenceRow).toBe(3);
  });
});
