import 'reflect-metadata';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { PropagatorDemoApp } from './components/app/PropagatorDemoApp';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root container not found in document.');
}

createRoot(rootElement).render(
  <StrictMode>
    <PropagatorDemoApp />
  </StrictMode>,
);
