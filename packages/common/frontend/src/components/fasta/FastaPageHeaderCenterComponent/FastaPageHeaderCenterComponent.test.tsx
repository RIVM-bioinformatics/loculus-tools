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

import { FastaPageHeaderCenterComponent } from './FastaPageHeaderCenterComponent';

describe('FastaPageHeaderCenterComponent', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows sequence and metadata counts only when their counts are positive', () => {
    const { rerender } = render(
      <FastaPageHeaderCenterComponent
        metaDataCount={0}
        sequenceCount={0}
      />,
    );
    expect(screen.queryByText('0 Sequences')).toBeNull();
    expect(screen.queryByText('0 Metadata Records')).toBeNull();

    rerender(
      <FastaPageHeaderCenterComponent
        metaDataCount={2}
        sequenceCount={5}
      />,
    );

    expect(screen.getByText('5 Sequences')).toBeTruthy();
    expect(screen.getByText('2 Metadata Records')).toBeTruthy();
  });
});
