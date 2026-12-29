// @vitest-environment jsdom
import 'reflect-metadata';
import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { WindowService } from '@gen-epix/ui-core/classes/services/WindowService';

import { UrlService } from './UrlService';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('UrlService submission parameters', () => {
  it('reads target-organism from the deep-link query parameters', () => {
    const params = UrlService.getParamsFromUrl(
      'https://propagator.example/?return-url=https%3A%2F%2Fbackend.example&target-organism=target&input-fasta=https%3A%2F%2Fdata.example%2Fsequences.fasta&input-metadata=https%3A%2F%2Fdata.example%2Fmetadata.tsv',
    );

    expect(params.targetOrganism).toBe('target');
    expect(params.targetOrganisms).toEqual(['target']);
  });

  it('parses Loculus record-merger source, API, and plural target organisms', () => {
    const params = UrlService.getParamsFromUrl(
      'https://record-merger.example/?api-url=https%3A%2F%2Fapi.example&return-url=https%3A%2F%2Fbackend.example&source-organism=measles-curated&target-organisms=%5B%22measles-curated%22%2C%22measles-uncurated%22%5D&target-organisms=measles-curated',
    );

    expect(params).toMatchObject({
      apiUrl: 'https://api.example',
      returnUrl: 'https://backend.example',
      sourceOrganism: 'measles-curated',
      targetOrganisms: ['measles-curated', 'measles-uncurated'],
    });
  });

  it('parses valid authentication, return, submission, and input URLs', () => {
    const params = UrlService.getParamsFromUrl(
      'https://app.example/?auth-client-id=client&auth-endpoint=https%3A%2F%2Fauth.example&auth-realm=realm&input-fasta=https%3A%2F%2Fdata.example%2Fsequences.fasta&input-metadata=http%3A%2F%2Flocalhost%3A3000%2Fmetadata.tsv&organism=virus&return-url=https%3A%2F%2Fbackend.example&target-organism=%20target%20',
    );

    expect(params).toMatchObject({
      authClientId: 'client',
      authEndpoint: 'https://auth.example',
      authRealm: 'realm',
      inputFastaUrl: 'https://data.example/sequences.fasta',
      inputFastaUrls: ['https://data.example/sequences.fasta'],
      inputMetadataUrl: 'http://localhost:3000/metadata.tsv',
      organism: 'virus',
      returnUrl: 'https://backend.example',
      targetOrganism: ' target ',
      targetOrganisms: ['target'],
    });
  });

  it('omits invalid remote resource URLs', () => {
    expect(UrlService.getParamsFromUrl(
      'https://app.example/?auth-endpoint=ftp%3A%2F%2Fauth.example&input-fasta=http%3A%2F%2Fdata.example%2Ffile.fasta&input-metadata=https%3A%2F%2Fdata.example%2Ffile.tsv%23fragment&return-url=http%3A%2F%2Fbackend.example',
    )).toMatchObject({
      authEndpoint: undefined,
      inputFastaUrl: undefined,
      inputMetadataUrl: undefined,
      returnUrl: undefined,
    });
  });

  it('updates parameter guards when the browser history changes', () => {
    window.history.replaceState(
      {},
      '',
      '/?auth-client-id=client&auth-endpoint=https%3A%2F%2Fauth.example&auth-realm=realm&return-url=https%3A%2F%2Fbackend.example&organism=virus&target-organism=target',
    );
    const service = new UrlService(WindowService.getInstance());

    expect(service.hasAuthParams()).toBe(true);
    expect(service.hasReturnParams()).toBe(true);
    expect(service.hasSubmissionParams()).toBe(true);

    window.history.replaceState({}, '', '/?return-url=https%3A%2F%2Fbackend.example&organism=virus&target-organism=%20%20');
    window.dispatchEvent(new Event('popstate'));

    expect(service.hasAuthParams()).toBe(false);
    expect(service.hasReturnParams()).toBe(true);
    expect(service.hasSubmissionParams()).toBe(false);
  });

  it('requires complete parameters for each supported workflow', () => {
    window.history.replaceState({}, '', '/?auth-client-id=client');
    const service = new UrlService(WindowService.getInstance());

    expect(service.hasAuthParams()).toBe(false);
    expect(service.hasReturnParams()).toBe(false);
    expect(service.hasSubmissionParams()).toBe(false);

    window.history.replaceState(
      {},
      '',
      '/?auth-client-id=client&auth-endpoint=https%3A%2F%2Fauth.example',
    );
    window.dispatchEvent(new Event('hashchange'));
    expect(service.hasAuthParams()).toBe(false);

    window.history.replaceState({}, '', '/?return-url=https%3A%2F%2Fbackend.example');
    window.dispatchEvent(new Event('loculus:urlparamschange'));
    expect(service.hasReturnParams()).toBe(false);
    expect(service.hasSubmissionParams()).toBe(false);

    window.history.replaceState(
      {},
      '',
      '/?return-url=https%3A%2F%2Fbackend.example&organism=virus',
    );
    window.dispatchEvent(new Event('popstate'));
    expect(service.hasReturnParams()).toBe(true);
    expect(service.data.targetOrganism).toBeUndefined();
    expect(service.hasSubmissionParams()).toBe(false);
  });

  it('uses the window URL when the document is unavailable', () => {
    window.history.replaceState(
      {},
      '',
      '/?return-url=https%3A%2F%2Fbackend.example&target-organism=target',
    );
    vi.spyOn(WindowService.prototype, 'document', 'get').mockReturnValue(null);

    const service = new UrlService(WindowService.getInstance());

    expect(service.hasSubmissionParams()).toBe(true);
  });
});
