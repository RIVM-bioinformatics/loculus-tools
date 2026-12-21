import 'reflect-metadata';
import { createTheme } from '@mui/material/styles';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import type { PhylogenyViewerConfig } from '../../../models/config.models';

import { TN93AioliService } from './TN93AioliService';

const serviceState = vi.hoisted(() => ({
  constructorSpy: vi.fn<(tool: string, config: unknown) => void>(),
  execSpy: vi.fn<(command: string, args: string[]) => Promise<string>>(),
  mountSpy: vi.fn<(file: File) => Promise<void>>(),
}));

const neighborJoiningState = vi.hoisted(() => ({
  constructorSpy: vi.fn<(
    matrix: number[][],
    taxa: string[],
    rooted: boolean,
    labelForTaxon: (taxon: string) => string,
  ) => void>(),
  getAsNewickSpy: vi.fn<() => string>(),
  runSpy: vi.fn<() => void>(),
}));

vi.mock('../../abstracts/AioliServiceAbstract', () => ({
  ['AioliServiceAbstract']: class AioliServiceAbstractMock {
    public constructor(tool: string, config: unknown) {
      serviceState.constructorSpy(tool, config);
    }

    protected async exec(command: string, args: string[] = []): Promise<string> {
      return serviceState.execSpy(command, args);
    }

    protected async mount(file: File): Promise<void> {
      return serviceState.mountSpy(file);
    }
  },
}));

vi.mock('neighbor-joining', () => ({
  ['RapidNeighborJoining']: class RapidNeighborJoiningMock {
    public constructor(
      matrix: number[][],
      taxa: string[],
      rooted: boolean,
      labelForTaxon: (taxon: string) => string,
    ) {
      neighborJoiningState.constructorSpy(matrix, taxa, rooted, labelForTaxon);
    }

    public getAsNewick(): string {
      return neighborJoiningState.getAsNewickSpy();
    }

    public run(): void {
      neighborJoiningState.runSpy();
    }
  },
}));

const createConfig = (aioli?: PhylogenyViewerConfig['aioli']): PhylogenyViewerConfig => ({
  applicationName: 'Test',
  theme: createTheme(),
  ...(aioli === undefined ? {} : { aioli }),
});

describe('TN93AioliService', () => {
  beforeEach(() => {
    serviceState.constructorSpy.mockReset();
    serviceState.execSpy.mockReset().mockResolvedValue('');
    serviceState.mountSpy.mockReset().mockResolvedValue(undefined);
    neighborJoiningState.constructorSpy.mockReset();
    neighborJoiningState.getAsNewickSpy.mockReset().mockReturnValue('((A,B),C);');
    neighborJoiningState.runSpy.mockReset();
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('converts valid TN93 rows into a symmetric matrix and returns the neighbor-joining tree', async () => {
    const config = createConfig({ tn93Tool: 'tn93/custom' });
    const fasta = '>A|accession\nACGT\n>B\nTGCA\n>C\nCCCC';
    serviceState.execSpy.mockResolvedValue([
      'A, B, 0.1',
      '   ',
      'malformed row',
      'B,C,not-a-number',
      'A,C,0.2,ignored',
      'A,B,0.4',
    ].join('\n'));
    const service = new TN93AioliService(config);

    await expect(service.getTree(fasta)).resolves.toBe('((A,B),C);');

    expect(serviceState.constructorSpy).toHaveBeenCalledExactlyOnceWith('tn93/custom', config);
    expect(serviceState.execSpy).toHaveBeenCalledExactlyOnceWith(
      'tn93',
      ['-t', '1.0', '-q', 'input.fasta'],
    );
    expect(serviceState.mountSpy).toHaveBeenCalledExactlyOnceWith(expect.any(File));
    const mountedFile = serviceState.mountSpy.mock.calls[0]?.[0];

    if (!mountedFile) {
      throw new Error('Expected the stripped FASTA file to be mounted.');
    }

    await expect(mountedFile.text()).resolves.toBe('>A\nACGT\n>B\nTGCA\n>C\nCCCC');
    expect(neighborJoiningState.constructorSpy).toHaveBeenCalledExactlyOnceWith(
      [
        [0, 0.4, 0.2],
        [0.4, 0, 0],
        [0.2, 0, 0],
      ],
      ['A', 'B', 'C'],
      false,
      expect.any(Function),
    );
    const labelForTaxon = neighborJoiningState.constructorSpy.mock.calls[0]?.[3];

    if (!labelForTaxon) {
      throw new Error('Expected the identity taxon label function.');
    }

    expect(labelForTaxon('A')).toBe('A');
    expect(neighborJoiningState.runSpy).toHaveBeenCalledOnce();
    expect(neighborJoiningState.getAsNewickSpy).toHaveBeenCalledOnce();
  });

  it('uses the default TN93 tool and rejects output without valid distance entries', async () => {
    serviceState.execSpy.mockResolvedValue('malformed row\n   \nA,B,NaN');
    const service = new TN93AioliService(createConfig());

    await expect(service.getTree('>A\nACGT')).rejects.toThrow(
      'TN93 produced no valid distance entries. Check that the input FASTA contains aligned sequences.',
    );

    expect(serviceState.constructorSpy).toHaveBeenCalledExactlyOnceWith(
      'tn93/1.0.11',
      expect.objectContaining({ applicationName: 'Test' }),
    );
    expect(neighborJoiningState.constructorSpy).not.toHaveBeenCalled();
  });
});
