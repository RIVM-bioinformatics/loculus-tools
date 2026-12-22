import { PageCommon } from '@rivm-loculus-tools/common-frontend/components/ui/PageCommon';

import { Propagator } from '../../components/ui/Propagator';

export const PropagatorMainPage = () => (
  <PageCommon
    isNoInteraction
    title={'Propagator'}
  >
    <Propagator />
  </PageCommon>
);
