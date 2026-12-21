import { createUiLibraryViteConfig } from '@rivm-loculus-tools/common-config';

// eslint-disable-next-line import-x/no-default-export
export default createUiLibraryViteConfig({
  root: import.meta.dirname,
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
