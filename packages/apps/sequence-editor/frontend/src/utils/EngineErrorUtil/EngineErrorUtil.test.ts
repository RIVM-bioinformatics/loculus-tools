import {
  describe,
  expect,
  it,
} from 'vitest';

import { EngineErrorUtil } from './EngineErrorUtil';

describe('EngineErrorUtil.getEngineErrorMessage', () => {
  it('includes an engine code and its message', () => {
    expect(EngineErrorUtil.getEngineErrorMessage({
      code: 'ERR_REVISION',
      message: 'Revision conflict',
    })).toBe('ERR_REVISION - Revision conflict');
  });

  it('uses the default message when no message is provided', () => {
    expect(EngineErrorUtil.getEngineErrorMessage({ code: 'ERR_ENGINE' })).toBe(
      'ERR_ENGINE - The sequence-editor command failed.',
    );
  });

  it.each([
    ['message without code', { message: 'Worker stopped' }, 'Worker stopped'],
    ['empty message', { message: '' }, ''],
    ['null', null, 'The sequence-editor command failed.'],
    ['undefined', undefined, 'The sequence-editor command failed.'],
    ['string', 'worker failed', 'The sequence-editor command failed.'],
    ['non-string code', { code: 4, message: 'Failed' }, 'Failed'],
  ])('returns a useful message for %s', (_label, error, expected) => {
    expect(EngineErrorUtil.getEngineErrorMessage(error)).toBe(expected);
  });
});
