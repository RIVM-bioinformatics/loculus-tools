// @vitest-environment jsdom
import 'reflect-metadata';
import {
  describe,
  expect,
  it,
} from 'vitest';
import { createTheme } from '@mui/material/styles';
import { WindowService } from '@gen-epix/ui-core/classes/services/WindowService';

import { EmotionCacheService } from './EmotionCacheService';

describe('EmotionCacheService', () => {
  it('creates a nonce-enabled cache in the document head', () => {
    const service = new EmotionCacheService(
      { applicationName: 'Test application', nonce: 'test-nonce', theme: createTheme() },
      WindowService.getInstance(),
    );

    expect(service.emotionCache.key).toBe('loculus-tools');
    expect(service.emotionCache.sheet.container).toBe(document.head);
    expect(service.emotionCache.sheet.nonce).toBe('test-nonce');
    expect(service.emotionCache.sheet.prepend).toBe(true);
  });

  it('does not prepend cache styles when no nonce is configured', () => {
    const service = new EmotionCacheService(
      { applicationName: 'Test application', theme: createTheme() },
      WindowService.getInstance(),
    );

    expect(service.emotionCache.sheet.nonce).toBeUndefined();
    expect(service.emotionCache.sheet.prepend).toBe(false);
  });
});
