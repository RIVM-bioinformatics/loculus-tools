import { App } from '@rivm-loculus-tools/common-frontend/components/app/App';

import { PropagatorMainPage } from '../../../pages/PropagatorMainPage';

export const PropagatorApp = () => (
  <App useAuthentication>
    <PropagatorMainPage />
  </App>
);
