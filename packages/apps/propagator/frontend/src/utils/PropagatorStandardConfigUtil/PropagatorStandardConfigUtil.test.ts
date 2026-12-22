import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { PropagatorPageHeader } from '../../components/ui/PropagatorPageHeader';

import { PropagatorStandardConfigUtil } from './PropagatorStandardConfigUtil';

const configMocks = vi.hoisted(() => ({
  createConfig: vi.fn(() => ({
    nonce: 'csp-nonce',
    pageConfig: { appBarHeight: 40 },
  })),
}));

vi.mock('@rivm-loculus-tools/common-frontend/utils/StandardConfigUtil', () => ({
  ['StandardConfigUtil']: {
    createConfig: configMocks.createConfig,
  },
}));

vi.mock('../../components/ui/PropagatorPageHeader', () => ({
  ['PropagatorPageHeader']: vi.fn(),
}));

describe('PropagatorStandardConfigUtil', () => {
  it('combines common defaults with the propagator application and header', () => {
    const config = PropagatorStandardConfigUtil.createConfig();

    expect(config).toMatchObject({
      applicationName: 'Propagator',
      nonce: 'csp-nonce',
      pageConfig: { appBarHeight: 40 },
    });
    expect(config.headerComponent).toBe(PropagatorPageHeader);
    expect(configMocks.createConfig).toHaveBeenCalledOnce();
  });
});
