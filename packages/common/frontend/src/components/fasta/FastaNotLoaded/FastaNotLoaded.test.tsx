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

import { FastaNotLoaded } from './FastaNotLoaded';

describe('FastaNotLoaded', () => {
  afterEach(() => {
    cleanup();
  });

  it('displays the empty-state content and opens the import dialog', () => {
    const showImportDialog = vi.fn();
    container.resolve(FastaDataEventBusService).addEventListener('onShowImportDialog', showImportDialog);

    render(
      <FastaNotLoaded
        description={'Load aligned sequences to continue.'}
        icon={(
          <span aria-hidden>
            {'DNA'}
          </span>
        )}
        title={'No sequences loaded'}
      />,
    );

    expect(screen.getByText('No sequences loaded')).toBeTruthy();
    expect(screen.getByText('Load aligned sequences to continue.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Load Data' }));

    expect(showImportDialog).toHaveBeenCalledOnce();
  });
});
