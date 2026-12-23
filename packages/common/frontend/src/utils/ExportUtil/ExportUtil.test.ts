// @vitest-environment jsdom
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { ExportUtil } from './ExportUtil';

const mocks = vi.hoisted(() => ({
  createDownloadUrl: vi.fn(),
}));

vi.mock('@gen-epix/ui-core/utils/DownloadUtil', () => ({
  ['DownloadUtil']: { createDownloadUrl: mocks.createDownloadUrl },
}));

describe('ExportUtil', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('reports a missing canvas for image and SVG exports', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    ExportUtil.downloadCanvasAsImage(null, 'png');
    ExportUtil.downloadCanvasAsSvg(null);

    expect(consoleError).toHaveBeenNthCalledWith(1, 'No canvas available for export.');
    expect(consoleError).toHaveBeenNthCalledWith(2, 'No canvas available for export.');
    expect(mocks.createDownloadUrl).not.toHaveBeenCalled();
  });

  it('downloads PNG data with the selected filename', () => {
    const canvas = document.createElement('canvas');
    const toDataURL = vi.spyOn(canvas, 'toDataURL').mockReturnValue('data:image/png;base64,abc');

    ExportUtil.downloadCanvasAsImage(canvas, 'png', 'tree');

    expect(toDataURL).toHaveBeenCalledWith('image/png', 0.95);
    expect(mocks.createDownloadUrl).toHaveBeenCalledExactlyOnceWith('data:image/png;base64,abc', 'tree.png');
  });

  it('paints JPEG exports on white before drawing the source canvas', () => {
    const sourceCanvas = document.createElement('canvas');
    sourceCanvas.width = 120;
    sourceCanvas.height = 60;
    const context = {
      drawImage: vi.fn(),
      fillRect: vi.fn(),
      fillStyle: '',
    } as unknown as CanvasRenderingContext2D;
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
    const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,abc');

    ExportUtil.downloadCanvasAsImage(sourceCanvas, 'jpeg');

    expect(getContext).toHaveBeenCalledWith('2d');
    expect(context.fillStyle).toBe('#FFFFFF');
    expect(context.fillRect).toHaveBeenCalledExactlyOnceWith(0, 0, 120, 60);
    expect(context.drawImage).toHaveBeenCalledExactlyOnceWith(sourceCanvas, 0, 0);
    expect(toDataURL).toHaveBeenCalledWith('image/jpeg', 0.95);
    expect(mocks.createDownloadUrl).toHaveBeenCalledExactlyOnceWith(
      'data:image/jpeg;base64,abc',
      'phylogenetic_tree.jpg',
    );
  });

  it('still downloads JPEG data when no canvas context is available', () => {
    const sourceCanvas = document.createElement('canvas');
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,abc');

    ExportUtil.downloadCanvasAsImage(sourceCanvas, 'jpeg');

    expect(mocks.createDownloadUrl).toHaveBeenCalledExactlyOnceWith(
      'data:image/jpeg;base64,abc',
      'phylogenetic_tree.jpg',
    );
  });

  it('downloads SVG content through a temporary object URL', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 80;
    canvas.height = 40;
    vi.spyOn(canvas, 'toDataURL').mockReturnValue('data:image/png;base64,tree');
    const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:tree');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });

    ExportUtil.downloadCanvasAsSvg(canvas, 'tree.svg');

    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(createObjectURL.mock.calls[0]?.[0]).toBeInstanceOf(Blob);
    expect(mocks.createDownloadUrl).toHaveBeenCalledExactlyOnceWith('blob:tree', 'tree.svg');
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:tree');
  });

  it.each([
    ['fasta', 'ACGT', 'sequence.fasta'],
    ['newick', '(a,b);', 'phylogenetic_tree.nwk'],
  ] as const)('downloads %s data and revokes its temporary URL', (format, content, filename) => {
    const createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:download');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });

    if (format === 'fasta') {
      ExportUtil.downloadFastaFile(content);
    } else {
      ExportUtil.downloadNewickFile(content);
    }

    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(createObjectURL.mock.calls[0]?.[0]).toBeInstanceOf(Blob);
    expect(mocks.createDownloadUrl).toHaveBeenCalledExactlyOnceWith('blob:download', filename);
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:download');
  });
});
