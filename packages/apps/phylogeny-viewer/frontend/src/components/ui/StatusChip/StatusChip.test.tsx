import {
  cleanup,
  render,
  screen,
} from '@testing-library/react';
import {
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';

import { StatusChip } from './StatusChip';

describe('StatusChip', () => {
  afterEach(() => {
    cleanup();
  });

  it.each([
    [false, 'MuiChip-colorPrimary'],
    [true, 'MuiChip-colorWarning'],
  ])('applies the expected color class when warning is %s', (hasWarning, colorClass) => {
    render(
      <StatusChip
        hasWarning={hasWarning}
        label={'Current status'}
      />,
    );

    const chip = screen.getByText('Current status').closest('.MuiChip-root');
    expect(chip?.className).toContain(colorClass);
  });
});
