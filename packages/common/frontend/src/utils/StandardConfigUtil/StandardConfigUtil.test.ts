// @vitest-environment jsdom
import 'reflect-metadata';
import {
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';

import { StandardConfigUtil } from './StandardConfigUtil';

describe('StandardConfigUtil.createConfig', () => {
  afterEach(() => {
    document.head.replaceChildren();
  });

  it('includes the CSP nonce and standard page layout settings', () => {
    const meta = document.createElement('meta');
    meta.name = 'csp-nonce';
    meta.content = 'test-nonce';
    document.head.append(meta);

    expect(StandardConfigUtil.createConfig()).toEqual({
      nonce: 'test-nonce',
      pageConfig: { appBarHeight: 48 },
    });
  });

  it('leaves the nonce undefined when no CSP meta tag is present', () => {
    expect(StandardConfigUtil.createConfig()).toEqual({
      nonce: undefined,
      pageConfig: { appBarHeight: 48 },
    });
  });
});
