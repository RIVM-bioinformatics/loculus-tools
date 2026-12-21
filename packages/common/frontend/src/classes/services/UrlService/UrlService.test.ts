import 'reflect-metadata';
import {
  describe,
  expect,
  it,
} from 'vitest';

import { UrlService } from './UrlService';

describe('UrlService submission parameters', () => {
  it('reads target-organism from the deep-link query parameters', () => {
    const params = UrlService.getParamsFromUrl(
      'https://propagator.example/?return-url=https%3A%2F%2Fbackend.example&target-organism=target&input-fasta=https%3A%2F%2Fdata.example%2Fsequences.fasta&input-metadata=https%3A%2F%2Fdata.example%2Fmetadata.tsv',
    );

    expect(params.targetOrganism).toBe('target');
  });
});
