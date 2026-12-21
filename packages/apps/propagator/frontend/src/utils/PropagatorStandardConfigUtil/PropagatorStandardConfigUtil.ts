import type { ConfigBase } from '@rivm-loculus-tools/common-frontend/models/config.models';
import { StandardConfigUtil } from '@rivm-loculus-tools/common-frontend/utils/StandardConfigUtil';

import { PropagatorPageHeader } from '../../components/ui/PropagatorPageHeader';

export class PropagatorStandardConfigUtil {
  public static createConfig(): Pick<ConfigBase, 'applicationName' | 'headerComponent'> & ReturnType<typeof StandardConfigUtil.createConfig> {
    return {
      ...StandardConfigUtil.createConfig(),
      applicationName: 'Propagator',
      headerComponent: PropagatorPageHeader,
    };
  }
}
