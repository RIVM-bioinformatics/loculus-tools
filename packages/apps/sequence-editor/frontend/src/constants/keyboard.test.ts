import 'reflect-metadata';
import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { container } from 'tsyringe';

import { SequenceEditorEventBusService } from '../classes/services/SequenceEditorEventBusService';

import { KEYBOARD_SHORTCUTS } from './keyboard';

const createKeyboardEvent = (target: EventTarget | null) => {
  const event = new KeyboardEvent('keydown', { cancelable: true });
  Object.defineProperty(event, 'target', { configurable: true, value: target });
  return event;
};

describe('KEYBOARD_SHORTCUTS', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prevents the browser default and emits for each configured shortcut', () => {
    const eventBus = container.resolve(SequenceEditorEventBusService);
    const emit = vi.spyOn(eventBus, 'emit');
    const shortcuts = Object.values(KEYBOARD_SHORTCUTS);

    for (const shortcut of shortcuts) {
      const event = createKeyboardEvent(document.createElement('div'));
      shortcut.callback(event);
      expect(event.defaultPrevented).toBe(true);
    }

    expect(emit).toHaveBeenCalledTimes(shortcuts.length);
  });

  it('maps Escape to the Deselect event', () => {
    const eventBus = container.resolve(SequenceEditorEventBusService);
    const emit = vi.spyOn(eventBus, 'emit');
    const event = createKeyboardEvent(document.createElement('div'));

    KEYBOARD_SHORTCUTS.deselect.callback(event);

    expect(event.defaultPrevented).toBe(true);
    expect(emit).toHaveBeenCalledWith('onDeselect');
  });

  it('preserves paste behavior in editable fields', () => {
    const eventBus = container.resolve(SequenceEditorEventBusService);
    const emit = vi.spyOn(eventBus, 'emit');
    const editableElement = document.createElement('div');
    Object.defineProperty(editableElement, 'isContentEditable', { value: true });
    const inputElement = document.createElement('input');

    for (const target of [editableElement, inputElement]) {
      const event = createKeyboardEvent(target);
      KEYBOARD_SHORTCUTS.pasteFasta.callback(event);
      expect(event.defaultPrevented).toBe(false);
    }

    expect(emit).not.toHaveBeenCalled();
  });
});
