import { createTheme } from '@mui/material/styles';
import type {
  AioliConfig,
  AioliInstance,
  AioliTool,
} from '@biowasm/aioli';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import type { PhylogenyViewerConfig } from '../../../models/config.models';

import { AioliServiceAbstract } from './AioliServiceAbstract';

const aioliState = vi.hoisted(() => {
  let instance: AioliInstance | undefined;

  return {
    constructorSpy: vi.fn<(tool: AioliTool | readonly AioliTool[], config?: AioliConfig) => void>(),
    getInstance: (): AioliInstance => {
      if (!instance) {
        throw new Error('Aioli instance has not been configured.');
      }

      return instance;
    },
    setInstance: (value: AioliInstance) => {
      instance = value;
    },
  };
});

vi.mock('@biowasm/aioli', () => ({
  default: class AioliMock implements PromiseLike<AioliInstance> {
    public constructor(tool: AioliTool | readonly AioliTool[], config?: AioliConfig) {
      aioliState.constructorSpy(tool, config);
    }

    public async then<TResult1 = AioliInstance, TResult2 = never>(
      onfulfilled?: ((value: AioliInstance) => PromiseLike<TResult1> | TResult1) | null,
      onrejected?: ((reason: unknown) => PromiseLike<TResult2> | TResult2) | null,
    ): Promise<TResult1 | TResult2> {
      return Promise.resolve(aioliState.getInstance()).then(onfulfilled, onrejected);
    }
  },
}));

class TestAioliService extends AioliServiceAbstract {
  public constructor(tool: string, config: PhylogenyViewerConfig) {
    super(tool, config);
  }

  public async execute(command: string, args?: string[]): Promise<string> {
    return this.exec(command, args);
  }

  public override async getTree(fastaContent: string): Promise<string> {
    return this.exec(fastaContent);
  }

  public async mountFile(file: File): Promise<void> {
    return this.mount(file);
  }
}

const createAioliInstance = (
  exec = vi.fn<AioliInstance['exec']>().mockResolvedValue(''),
  mount = vi.fn<AioliInstance['mount']>().mockResolvedValue([]),
): AioliInstance => ({
  cat: vi.fn<AioliInstance['cat']>().mockResolvedValue(false),
  cd: vi.fn<AioliInstance['cd']>().mockResolvedValue(undefined),
  close: vi.fn<AioliInstance['close']>().mockResolvedValue(undefined),
  download: vi.fn<AioliInstance['download']>().mockResolvedValue(false),
  downloadBlob: vi.fn<AioliInstance['downloadBlob']>().mockResolvedValue(false),
  exec,
  init: vi.fn<AioliInstance['init']>().mockResolvedValue(true),
  ls: vi.fn<AioliInstance['ls']>().mockResolvedValue(false),
  mkdir: vi.fn<AioliInstance['mkdir']>().mockResolvedValue(true),
  mount,
  pwd: vi.fn<AioliInstance['pwd']>().mockResolvedValue('/'),
  read: vi.fn<AioliInstance['read']>().mockResolvedValue(new Uint8Array()),
  reinit: vi.fn<AioliInstance['reinit']>().mockResolvedValue(undefined),
  stdin: '',
  write: vi.fn<AioliInstance['write']>().mockResolvedValue(undefined),
});

const createConfig = (aioli?: PhylogenyViewerConfig['aioli']): PhylogenyViewerConfig => ({
  applicationName: 'Test',
  theme: createTheme(),
  ...(aioli === undefined ? {} : { aioli }),
});

describe('AioliServiceAbstract', () => {
  let aioliInstance: AioliInstance;

  beforeEach(() => {
    aioliInstance = createAioliInstance();
    aioliState.constructorSpy.mockClear();
    aioliState.setInstance(aioliInstance);
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a default Aioli instance once and reuses it for commands and mounted files', async () => {
    const service = new TestAioliService('test-tool', createConfig());

    await service.execute('first');
    await service.execute('second');
    await service.mountFile(new File(['sequence'], 'input.fasta'));

    expect(aioliState.constructorSpy).toHaveBeenCalledExactlyOnceWith('test-tool', undefined);
    expect(aioliInstance.exec).toHaveBeenNthCalledWith(1, 'first');
    expect(aioliInstance.exec).toHaveBeenNthCalledWith(2, 'second');
    expect(aioliInstance.mount).toHaveBeenCalledWith(expect.any(File));
  });

  it('passes the configured CDN URL for both Aioli CDN settings', async () => {
    const service = new TestAioliService(
      'test-tool',
      createConfig({ cdnUrl: 'https://cdn.example.test' }),
    );

    await service.execute('tree');

    expect(aioliState.constructorSpy).toHaveBeenCalledWith('test-tool', {
      urlCDN: 'https://cdn.example.test',
      urlCDNStg: 'https://cdn.example.test',
    });
  });

  it('trims commands and joins provided arguments', async () => {
    const service = new TestAioliService('test-tool', createConfig());

    await service.execute('  fasttree  ', ['-nt', 'input.fasta']);

    expect(aioliInstance.exec).toHaveBeenCalledWith('fasttree   -nt input.fasta');
  });

  it('returns string output unchanged', async () => {
    aioliInstance = createAioliInstance(vi.fn<AioliInstance['exec']>().mockResolvedValue('(a,b);'));
    aioliState.setInstance(aioliInstance);
    const service = new TestAioliService('test-tool', createConfig());

    await expect(service.execute('tree')).resolves.toBe('(a,b);');
  });

  it('returns stdout when Aioli returns an execution result', async () => {
    aioliInstance = createAioliInstance(
      vi.fn<AioliInstance['exec']>().mockResolvedValue({ stderr: '', stdout: '(a,b);' }),
    );
    aioliState.setInstance(aioliInstance);
    const service = new TestAioliService('test-tool', createConfig());

    await expect(service.execute('tree')).resolves.toBe('(a,b);');
  });

  it('serializes an execution result when it has no stdout', async () => {
    const result = { stderr: 'warning', stdout: '' };
    aioliInstance = createAioliInstance(vi.fn<AioliInstance['exec']>().mockResolvedValue(result));
    aioliState.setInstance(aioliInstance);
    const service = new TestAioliService('test-tool', createConfig());

    await expect(service.execute('tree')).resolves.toBe(JSON.stringify(result));
  });

  it('logs and rethrows command execution failures', async () => {
    const error = new Error('execution failed');
    aioliInstance = createAioliInstance(vi.fn<AioliInstance['exec']>().mockRejectedValue(error));
    aioliState.setInstance(aioliInstance);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const service = new TestAioliService('test-tool', createConfig());

    await expect(service.execute('tree')).rejects.toBe(error);
    expect(errorSpy).toHaveBeenCalledWith(
      "[BiowasmService] Execution failed for 'tree':",
      error,
    );
  });

  it('logs and rethrows file mount failures', async () => {
    const error = new Error('mount failed');
    aioliInstance = createAioliInstance(
      vi.fn<AioliInstance['exec']>().mockResolvedValue(''),
      vi.fn<AioliInstance['mount']>().mockRejectedValue(error),
    );
    aioliState.setInstance(aioliInstance);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const service = new TestAioliService('test-tool', createConfig());
    const file = new File(['sequence'], 'input.fasta');

    await expect(service.mountFile(file)).rejects.toBe(error);
    expect(errorSpy).toHaveBeenCalledWith('[BiowasmService] Failed to mount file:', error);
    expect(aioliInstance.mount).toHaveBeenCalledWith(file);
  });
});
