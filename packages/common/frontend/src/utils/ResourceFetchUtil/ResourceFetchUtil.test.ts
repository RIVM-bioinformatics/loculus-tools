import 'reflect-metadata';
import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { ResourceFetchUtil } from './ResourceFetchUtil';

describe('ResourceFetchUtil.fetchText', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects invalid URLs without making a network request', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);

    await expect(ResourceFetchUtil.fetchText('/relative.fasta', 'FASTA')).rejects.toThrow('Invalid FASTA URL.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns response text for valid URLs', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response('>sample\nACGT'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(ResourceFetchUtil.fetchText('https://data.example/sample.fasta', 'FASTA')).resolves.toBe(
      '>sample\nACGT',
    );
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('https://data.example/sample.fasta', undefined);
  });

  it('forwards an abort signal and rejects unsuccessful responses with their status', async () => {
    const signal = new AbortController().signal;
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('metadata', { status: 200 }))
      .mockResolvedValueOnce(new Response('', { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(ResourceFetchUtil.fetchText('https://data.example/metadata.tsv', 'Metadata', signal)).resolves.toBe(
      'metadata',
    );
    await expect(ResourceFetchUtil.fetchText('https://data.example/unavailable.tsv', 'Metadata')).rejects.toThrow(
      'Metadata fetch failed (503)',
    );
    expect(fetchMock).toHaveBeenNthCalledWith(1, 'https://data.example/metadata.tsv', { signal });
  });
});
