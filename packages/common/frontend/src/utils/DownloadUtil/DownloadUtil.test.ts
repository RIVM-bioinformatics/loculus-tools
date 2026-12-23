import {
  describe,
  expect,
  it,
} from 'vitest';

import { DownloadUtil } from './DownloadUtil';

describe('DownloadUtil.datasetFilename', () => {
  it.each([
    ['  sample.fasta  ', 'sample.fasta'],
    ['sample name.fasta', 'sample_name.fasta'],
    ['...sample...', 'sample.fasta'],
    ['...', 'alignment.fasta'],
    ['', 'alignment.fasta'],
  ])('normalizes %j to %j', (label, expected) => {
    expect(DownloadUtil.datasetFilename(label)).toBe(expected);
  });

  it('limits the sanitized dataset name to 80 characters', () => {
    const label = 'a'.repeat(90);

    expect(DownloadUtil.datasetFilename(label)).toBe(`${'a'.repeat(80)}.fasta`);
  });
});
