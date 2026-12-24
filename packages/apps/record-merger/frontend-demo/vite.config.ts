/// <reference types="vitest" />

import { execSync } from 'child_process';
import { resolve } from 'path';
import { readFileSync } from 'fs';

import react from '@vitejs/plugin-react';
import svgr from 'vite-plugin-svgr';
import { esmExternalRequirePlugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { findGitRootPath } from '@gen-epix/tools-lib';

// eslint-disable-next-line import-x/extensions
import packageJson from './package.json' with { type: 'json' };

const gitRootPath = findGitRootPath();
const submitMockStatusCode = 200;
const submitMockDelayMs = 1500;

let commitHash = 'not-a-git-repo';
try {
  commitHash = execSync('git rev-parse --short HEAD').toString().trim();
} catch {
  // not a git repo or git is unavailable
}

// https://vitejs.dev/config/
// eslint-disable-next-line import-x/no-default-export
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        app: resolve(import.meta.dirname, 'index.html'),
      },
    },
  },
  define: {
    // eslint-disable-next-line @typescript-eslint/naming-convention
    __COMMIT_HASH__: JSON.stringify(commitHash.trim()),
    // eslint-disable-next-line @typescript-eslint/naming-convention
    __PACKAGE_JSON_VERSION__: JSON.stringify((packageJson.version).trim()),
  },
  html: {
    cspNonce: '**CSP_NONCE**',
  },
  optimizeDeps: {
    rolldownOptions: {
      plugins: [esmExternalRequirePlugin()],
    },
  },
  plugins: [
    react(),
    svgr(),
    {
      configureServer: (server) => {
        server.middlewares.use((request, response, next) => {
          if (
            request.method === 'GET' &&
            /^\/sarscov2\/sample\/referenceGenome(?:\?.*)?$/.test(request.url ?? '')
          ) {
            const fasta = readFileSync(
              resolve(import.meta.dirname, 'public/sample-data/sarscov2_reference.fasta'),
              'utf8',
            );
            const [header, ...sequenceLines] = fasta.trim().split(/\r?\n/);
            response.statusCode = 200;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({
              genes: [],
              nucleotideSequences: [
                {
                  name: header.replace(/^>/, '').split(/\s/, 1)[0],
                  sequence: sequenceLines.join(''),
                },
              ],
            }));
            return;
          }

          if (request.method !== 'POST' || !/^\/[^/]+\/submit(?:\?.*)?$/.test(request.url ?? '')) {
            next();
            return;
          }

          setTimeout(() => {
            response.statusCode = submitMockStatusCode;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ message: 'Combined record submitted successfully (mock).' }));
          }, submitMockDelayMs);
        });
      },
      name: 'record-merger-demo-loculus-api-mock',
    },
  ],
  resolve: {
    dedupe: [
      '@emotion/cache',
      '@emotion/react',
      '@emotion/styled',
      '@mui/icons-material',
      '@mui/material',
      '@mui/styled-engine',
      '@mui/system',
      '@mui/utils',
      '@mui/x-date-pickers',
      'i18next',
      'react-dom',
      'react-i18next',
      'react',
    ],
  },
  server: {
    https: process.env.NODE_ENV === 'development' ? {
      cert: readFileSync(resolve(gitRootPath, 'cert', 'cert.pem')),
      key: readFileSync(resolve(gitRootPath, 'cert', 'key.pem')),
    } : undefined,
    open: '/?auth-endpoint=http://localhost:8080/&auth-realm=loculus-tools&auth-client-id=backend-client&api-url=https://localhost:5022&return-url=https://localhost:5022&source-organism=sarscov2&target-organisms=sarscov2-curated%2Csarscov2-uncurated',
    port: 5022,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    server: {
      deps: {
        inline: ['@mui/material', 'react-transition-group'],
      },
    },
    setupFiles: ['./src/test/setup.ts'],
    testTimeout: 5000,
  },
});
