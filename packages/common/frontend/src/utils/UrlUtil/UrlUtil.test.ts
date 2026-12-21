// @vitest-environment jsdom
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { UrlUtil } from './UrlUtil';

const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
}));

vi.mock('tsyringe', () => ({
  container: { resolve: mocks.resolve },
}));

vi.mock('@gen-epix/ui-core/classes/services/WindowService', () => ({
  ['WindowService']: class {},
}));

describe('UrlUtil', () => {
  const replaceState = vi.fn();
  const dispatchEvent = vi.fn();
  const windowService = {
    window: {
      dispatchEvent,
      history: { replaceState },
      location: { href: 'https://example.org/app/page?query=value#section' },
    },
  };

  beforeEach(() => {
    mocks.resolve.mockReturnValue(windowService);
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clears URL query parameters and emits the URL-change event', () => {
    UrlUtil.clearSearchParams();

    expect(replaceState).toHaveBeenCalledExactlyOnceWith(
      null,
      '',
      'https://example.org/app/page#section',
    );
    expect(dispatchEvent).toHaveBeenCalledOnce();
    expect(dispatchEvent.mock.calls[0]?.[0]).toMatchObject({ type: 'loculus:urlparamschange' });
  });

  it('returns the site origin and first path segment', () => {
    expect(UrlUtil.getBaseURLWithPath()).toBe('https://example.org/app');
  });

  it.each([
    ['https://data.example/path/file.fasta', 'file.fasta'],
    ['https://data.example/', 'data.example.fasta'],
    ['not a URL', 'remote-alignment.fasta'],
    ['https://data.example/%E0%A4%A', 'remote-alignment.fasta'],
  ])('derives a FASTA label from %j', (url, expected) => {
    expect(UrlUtil.fastaLabelFromUrl(url)).toBe(expected);
  });

  it.each([
    ['https://data.example/file.fasta', true],
    [' http://localhost:3000/file.fasta ', true],
    ['http://127.0.0.1/file.fasta', true],
    ['http://[::1]/file.fasta', true],
    ['http://data.example/file.fasta', false],
    ['ftp://data.example/file.fasta', false],
    ['https://user:pass@data.example/file.fasta', false],
    ['https://data.example/file.fasta#fragment', false],
    ['not a URL', false],
  ])('validates resource URL %j', (url, expected) => {
    expect(UrlUtil.isValidResourceUrl(url)).toBe(expected);
  });
});
