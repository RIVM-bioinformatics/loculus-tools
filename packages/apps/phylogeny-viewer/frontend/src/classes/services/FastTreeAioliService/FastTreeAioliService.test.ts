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

import { FastTreeAioliService } from './FastTreeAioliService';

const serviceState = vi.hoisted(() => ({
  constructorSpy: vi.fn<(tool: string, config: unknown) => void>(),
  execSpy: vi.fn<(command: string, args: string[]) => Promise<string>>(),
  mountSpy: vi.fn<(file: File) => Promise<void>>(),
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

const createConfig = (aioli?: PhylogenyViewerConfig['aioli']): PhylogenyViewerConfig => ({
  applicationName: 'Test',
  theme: createTheme(),
  ...(aioli === undefined ? {} : { aioli }),
});

describe('FastTreeAioliService', () => {
  beforeEach(() => {
    serviceState.constructorSpy.mockReset();
    serviceState.execSpy.mockReset().mockResolvedValue('(A,B);');
    serviceState.mountSpy.mockReset().mockResolvedValue(undefined);
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses the default tool, strips FASTA headers, and builds the default FastTree command', async () => {
    const fasta = '>sample|accession\nACGT\n>other description\nTGCA';
    const output = 'FastTree output\r\n((sample:1,\tother:2):0.5,outgroup:3);\r\n';
    serviceState.execSpy.mockResolvedValue(output);
    const service = new FastTreeAioliService(createConfig());

    await expect(service.getTree(fasta)).resolves.toBe('((sample:1,other:2):0.5,outgroup:3);');

    expect(serviceState.constructorSpy).toHaveBeenCalledWith(
      'fasttree/2.2.0',
      expect.objectContaining({ applicationName: 'Test' }),
    );
    expect(serviceState.execSpy).toHaveBeenCalledExactlyOnceWith(
      'fasttree',
      ['-nt', '-noml', '-fastest', 'input.fasta'],
    );
    expect(serviceState.mountSpy).toHaveBeenCalledExactlyOnceWith(expect.any(File));
    const mountedFile = serviceState.mountSpy.mock.calls[0]?.[0];

    if (!mountedFile) {
      throw new Error('Expected the stripped FASTA file to be mounted.');
    }

    await expect(mountedFile.text()).resolves.toBe('>sample\nACGT\n>other description\nTGCA');
  });

  it('uses a configured tool and includes enabled maximum-likelihood options', async () => {
    const config = createConfig({ fasttreeTool: 'fasttree/custom' });
    const service = new FastTreeAioliService(config);

    await service.getTree('>sample\nACGT', 'ml', {
      bootstrapping: 100,
      gamma: true,
      model: 'gtr',
      spr: 5,
    });

    expect(serviceState.constructorSpy).toHaveBeenCalledWith('fasttree/custom', config);
    expect(serviceState.execSpy).toHaveBeenCalledExactlyOnceWith(
      'fasttree',
      ['-nt', '-gtr', '-gamma', '-boot', '100', '-spr', '5', 'input.fasta'],
    );
  });

  it('omits maximum-likelihood options when parameters are absent', async () => {
    const service = new FastTreeAioliService(createConfig());

    await service.getTree('>sample\nACGT', 'ml');

    expect(serviceState.execSpy).toHaveBeenCalledExactlyOnceWith('fasttree', ['-nt', 'input.fasta']);
  });

  it('omits maximum-likelihood options for disabled and non-positive parameter values', async () => {
    const service = new FastTreeAioliService(createConfig());

    await service.getTree('>sample\nACGT', 'ml', {
      bootstrapping: 0,
      gamma: false,
      model: 'jc',
      spr: -1,
    });

    expect(serviceState.execSpy).toHaveBeenCalledExactlyOnceWith('fasttree', ['-nt', 'input.fasta']);
  });

  it('extracts a tree when a quoted label contains a closing parenthesis', async () => {
    serviceState.execSpy.mockResolvedValue("FastTree output\n('A)B',C);\n");
    const service = new FastTreeAioliService(createConfig());

    await expect(service.getTree('>sample\nACGT')).resolves.toBe("('A)B',C);");
  });

  it('rejects output without a terminating semicolon', async () => {
    serviceState.execSpy.mockResolvedValue('(A,B)');
    const service = new FastTreeAioliService(createConfig());

    await expect(service.getTree('>sample\nACGT')).rejects.toThrow(
      'No terminating semicolon (;) found in tree output.',
    );
  });

  it('rejects output without a Newick tree', async () => {
    serviceState.execSpy.mockResolvedValue('FastTree returned no tree;');
    const service = new FastTreeAioliService(createConfig());

    await expect(service.getTree('>sample\nACGT')).rejects.toThrow(
      'Could not extract valid Newick tree from FastTree output:\nFastTree returned no tree;',
    );
  });
});
