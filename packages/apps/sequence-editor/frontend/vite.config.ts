import { createUiLibraryViteConfig } from '@rivm-loculus-tools/common-config';

import { createPaletteSchemaPlugin } from './src/vite/paletteSchemaPlugin/paletteSchemaPlugin.ts'; // eslint-disable-line import-x/extensions

// eslint-disable-next-line import-x/no-default-export
export default createUiLibraryViteConfig({
  additionalEntryDirectories: ['vite'],
  additionalFlatEntryDirectories: ['types'],
  base: './',
  injectCss: true,
  plugins: [createPaletteSchemaPlugin()],
  root: import.meta.dirname,
  test: {
    coverage: {
      exclude: [
        'node_modules/',
        'dist/',
        '.next/',
        'build/',
        'src/api/**/*',
        '**/*.config.{js,ts}',
        '**/*.test.{js,ts,jsx,tsx}',
        '**/*.spec.{js,ts,jsx,tsx}',
        '**/test/**',
        '**/tests/**',
      ],
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      reportsDirectory: './coverage',
    },
    projects: [
      {
        test: {
          environment: 'jsdom',
          globals: true,
          include: [
            'src/**/*.test.ts',
          ],
          name: 'unit',
          server: {
            deps: {
              inline: ['@mui/material', 'react-transition-group'],
            },
          },
          testTimeout: 5000,
        },
      },
      {
        test: {
          environment: 'jsdom',
          globals: true,
          include: [
            'src/**/*.test.tsx',
          ],
          name: 'component',
          server: {
            deps: {
              inline: ['@mui/material', 'react-transition-group'],
            },
          },
          testTimeout: 5000,
        },
      },
    ],
  },
  useReactPlugin: true,
  useSvgrPlugin: true,
});
