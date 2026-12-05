/**
 * Prototype entry point.
 *
 * This file is the only place the prototype touches the document root. It loads
 * the generated palette first so no component can paint before its tokens
 * exist, then mounts the isolated store.
 */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/palette.generated.css';
import './styles/app.css';
import { StoreProvider } from './lib/store';
import { App } from './app';

const container = document.getElementById('root');
if (!container) throw new Error('Prototype root element is missing from index.html');

createRoot(container).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>
);
