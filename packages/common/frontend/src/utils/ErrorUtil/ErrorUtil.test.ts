import {
  describe,
  expect,
  it,
} from 'vitest';

import { ErrorUtil } from './ErrorUtil';

describe('ErrorUtil.getErrorMessage', () => {
  it('returns an Error message', () => {
    expect(ErrorUtil.getErrorMessage(new Error('request failed'), 'fallback')).toBe('request failed');
  });

  it.each([null, 'request failed', { message: 'request failed' }])(
    'uses the fallback for non-Error values',
    (error) => {
      expect(ErrorUtil.getErrorMessage(error, 'fallback')).toBe('fallback');
    },
  );
});
