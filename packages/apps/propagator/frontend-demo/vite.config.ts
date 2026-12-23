import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// eslint-disable-next-line import-x/no-default-export
export default defineConfig({
  plugins: [
    react(),
    {
      configureServer: (server) => {
        server.middlewares.use((request, response, next) => {
          if (request.method !== 'POST' || !/^\/[^/]+\/submit(?:\?.*)?$/.test(request.url ?? '')) {
            next();
            return;
          }

          setTimeout(() => {
            response.statusCode = 200;
            response.setHeader('Content-Type', 'application/json');
            response.end('[]');
          }, 3000);
        });
      },
      name: 'propagator-demo-submit-mock',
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
      'i18next',
      'react-dom',
      'react-i18next',
      'react',
    ],
  },
  server: {
    https: process.env.NODE_ENV === 'development' ? {
      cert: readFileSync(resolve(import.meta.dirname, '../../../../cert/cert.pem')),
      key: readFileSync(resolve(import.meta.dirname, '../../../../cert/key.pem')),
    } : undefined,
    open: '/?auth-endpoint=http://localhost:8080/&auth-realm=loculus-tools&auth-client-id=backend-client&return-url=https://localhost:5022&target-organism=sarscov2&input-fasta=https://localhost:5022/sample-data/propagator_demo.fasta&input-metadata=https://localhost:5022/sample-data/propagator_demo_metadata.tsv',
    port: 5022,
  },
});
