import 'reflect-metadata';
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { container } from 'tsyringe';

import { FastaDataEventBusService } from '../../../classes/services/FastaDataEventBusService';

import { FastaPageHeaderImportButton } from './FastaPageHeaderImportButton';

describe('FastaPageHeaderImportButton', () => {
  afterEach(() => {
    cleanup();
  });

  it('emits the import-dialog event when clicked', () => {
    const showImportDialog = vi.fn();
    container.resolve(FastaDataEventBusService).addEventListener('onShowImportDialog', showImportDialog);

    render(
      <FastaPageHeaderImportButton />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Import Data' }));

    expect(showImportDialog).toHaveBeenCalledOnce();
  });
});
