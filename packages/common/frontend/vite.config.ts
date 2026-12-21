import { createUiLibraryViteConfig } from '@rivm-loculus-tools/common-config';

// eslint-disable-next-line import-x/no-default-export
export default createUiLibraryViteConfig({
  root: import.meta.dirname,
  test: {
    coverage: {
      exclude: [
        'node_modules/',
        'dist/',
        'coverage/',
        '**/*.config.{js,ts}',
        '**/*.test.{js,ts,tsx}',
        '**/*.spec.{js,ts,tsx}',
        '**/*.d.ts',
        '**/test/**',
        '**/tests/**',
      ],
      provider: 'v8',
      reportsDirectory: './coverage',
    },
    projects: [
      {
        test: {
          environment: 'node',
          globals: true,
          include: ['src/**/*.test.ts'],
          name: 'unit',
        },
      },
      {
        test: {
          environment: 'jsdom',
          globals: true,
          include: ['src/**/*.test.tsx'],
          name: 'component',
        },
      },
    ],
  },
});
