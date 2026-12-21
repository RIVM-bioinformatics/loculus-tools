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

import { ButtonWithMenu } from './ButtonWithMenu';

describe('ButtonWithMenu', () => {
  afterEach(() => {
    cleanup();
  });

  it('opens the menu, invokes an enabled action, and closes it', async () => {
    const onDownload = vi.fn();
    render(
      <ButtonWithMenu
        items={[
          { icon: <span />, label: 'Download FASTA', onClick: onDownload },
          { disabled: true, icon: <span />, label: 'Unavailable', onClick: vi.fn() },
        ]}
        label={'Export'}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Download FASTA' }));

    expect(onDownload).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });

  it('does not open when the trigger button is disabled', () => {
    render(
      <ButtonWithMenu
        disabled
        items={[]}
        label={'Export'}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Export' }));

    expect(screen.queryByRole('menu')).toBeNull();
  });
});
