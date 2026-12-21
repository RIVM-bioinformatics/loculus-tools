import 'reflect-metadata';
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { EDITOR_DIRECTION } from '../../../models/editor.models';

import { SequenceEditorEventBusService } from './SequenceEditorEventBusService';

describe('SequenceEditorEventBusService', () => {
  it('delivers typed editor events and payloads only to listeners for that event', () => {
    const eventBus = new SequenceEditorEventBusService();
    const searchListener = vi.fn();
    const movementListener = vi.fn();

    eventBus.addEventListener('onSearch', searchListener);
    eventBus.addEventListener('onMoveSelection', movementListener);
    eventBus.emit('onSearch', 'ACGT');
    eventBus.emit('onMoveSelection', EDITOR_DIRECTION.UP);

    expect(searchListener).toHaveBeenCalledExactlyOnceWith('ACGT');
    expect(movementListener).toHaveBeenCalledExactlyOnceWith(EDITOR_DIRECTION.UP);
  });
});
