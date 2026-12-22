import 'reflect-metadata';
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { FastaDataEventBusService } from './FastaDataEventBusService';

describe('FastaDataEventBusService', () => {
  it('delivers import-dialog events and their optional error message', () => {
    const eventBus = new FastaDataEventBusService();
    const showListener = vi.fn();
    const closeListener = vi.fn();

    eventBus.addEventListener('onShowImportDialog', showListener);
    eventBus.addEventListener('onCloseImportDialog', closeListener);
    eventBus.emit('onShowImportDialog');
    eventBus.emit('onShowImportDialog', 'Invalid FASTA input');
    eventBus.emit('onCloseImportDialog');

    expect(showListener).toHaveBeenNthCalledWith(1, undefined);
    expect(showListener).toHaveBeenNthCalledWith(2, 'Invalid FASTA input');
    expect(closeListener).toHaveBeenCalledOnce();
  });
});
