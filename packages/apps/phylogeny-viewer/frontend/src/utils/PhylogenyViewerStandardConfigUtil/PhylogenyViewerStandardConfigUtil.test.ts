import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { PhylogenyViewerPageDrawer } from '../../components/ui/PhylogenyViewerPageDrawer';
import { PhylogenyViewerPageHeader } from '../../components/ui/PhylogenyViewerPageHeader';

import { PhylogenyViewerStandardConfigUtil } from './PhylogenyViewerStandardConfigUtil';

const windowServiceMocks = vi.hoisted(() => ({
  getInstance: vi.fn(),
}));

vi.mock('@gen-epix/ui-core/classes/services/WindowService', () => ({
  ['WindowService']: {
    getInstance: windowServiceMocks.getInstance,
  },
}));

vi.mock('../../components/ui/PhylogenyViewerPageDrawer', () => ({
  ['PhylogenyViewerPageDrawer']: vi.fn(),
}));

vi.mock('../../components/ui/PhylogenyViewerPageHeader', () => ({
  ['PhylogenyViewerPageHeader']: vi.fn(),
}));

describe('PhylogenyViewerStandardConfigUtil', () => {
  beforeEach(() => {
    windowServiceMocks.getInstance.mockReturnValue({
      document: {
        querySelector: vi.fn().mockReturnValue(null),
      },
    });
  });

  it('combines common page defaults with phylogeny viewer components', () => {
    const config = PhylogenyViewerStandardConfigUtil.createConfig();

    expect(config).toMatchObject({
      applicationName: 'Phylogeny Viewer',
      nonce: undefined,
      pageConfig: { appBarHeight: 48 },
    });
    expect(config.drawerComponent).toBe(PhylogenyViewerPageDrawer);
    expect(config.headerComponent).toBe(PhylogenyViewerPageHeader);
  });

  it('uses the content security policy nonce when present', () => {
    const querySelector = vi.fn().mockReturnValue({
      getAttribute: vi.fn().mockReturnValue('test-nonce'),
    });
    windowServiceMocks.getInstance.mockReturnValue({ document: { querySelector } });

    expect(PhylogenyViewerStandardConfigUtil.createConfig().nonce).toBe('test-nonce');
    expect(querySelector).toHaveBeenCalledWith('meta[name="csp-nonce"]');
  });

  it('omits the nonce when the document or nonce content is unavailable', () => {
    windowServiceMocks.getInstance.mockReturnValue({ document: undefined });
    expect(PhylogenyViewerStandardConfigUtil.createConfig().nonce).toBeUndefined();

    windowServiceMocks.getInstance.mockReturnValue({
      document: {
        querySelector: vi.fn().mockReturnValue({
          getAttribute: vi.fn().mockReturnValue(null),
        }),
      },
    });
    expect(PhylogenyViewerStandardConfigUtil.createConfig().nonce).toBeUndefined();
  });
});
