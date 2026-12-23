import 'reflect-metadata';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { LoculusService } from '../../../classes/services/LoculusService';
import { I18nWrapper } from '../../ui/I18nWrapper/I18nWrapper';

import { FastaPageHeaderResetButton } from './FastaPageHeaderResetButton';

describe('FastaPageHeaderResetButton', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('clears the session and calls onReset after confirmation', async () => {
    window.history.replaceState(null, '', '/?input-fasta=https%3A%2F%2Fdata.example%2Ffile.fasta');
    const clear = vi.spyOn(LoculusService.prototype, 'clear');
    const onReset = vi.fn();

    render(
      <I18nWrapper>
        <FastaPageHeaderResetButton onReset={onReset} />
      </I18nWrapper>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Reset current session and dataset' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Reset' }));

    await waitFor(() => {
      expect(window.location.search).toBe('');
      expect(clear).toHaveBeenCalledOnce();
      expect(onReset).toHaveBeenCalledOnce();
    });
  });
});
