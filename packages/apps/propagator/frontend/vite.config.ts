import react from '@vitejs/plugin-react';
import dts from 'vite-plugin-dts';
import { defineConfig } from 'vitest/config';

// eslint-disable-next-line import-x/no-default-export
export default defineConfig({
  build: {
    lib: {
      entry: {
        'components/app/PropagatorApp': './src/components/app/PropagatorApp/index.ts',
        'pages/PropagatorMainPage': './src/pages/PropagatorMainPage/index.ts',
      },
      fileName: (_, entryName) => `${entryName}/index.js`,
      formats: ['es'],
    },
    rollupOptions: {
      external: [
        /^@emotion\//,
        /^@gen-epix\//,
        /^@mui\//,
        /^@rivm-loculus-tools\//,
        /^react(?:\/.*)?$/,
        /^react-dom(?:\/.*)?$/,
        'tsyringe',
      ],
    },
  },
  plugins: [
    react(),
    dts({
      entryRoot: './src',
      insertTypesEntry: false,
      tsconfigPath: './tsconfig.build.json',
    }),
  ],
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
