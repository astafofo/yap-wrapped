import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Vite's dev server injects an inline React Refresh preamble and talks to an HMR WebSocket.
 * The production CSP (in index.html, mirrored in vercel.json) forbids inline scripts, so for
 * `vite dev` only we allow inline scripts. `vite build` and `vite preview` keep the strict policy.
 */
function devCsp(): Plugin {
  return {
    name: 'yap-dev-csp',
    apply: 'serve',
    transformIndexHtml(html) {
      return html.replace("script-src 'self';", "script-src 'self' 'unsafe-inline';");
    },
  };
}

export default defineConfig({
  plugins: [react(), devCsp()],
  server: {
    port: 5173,
    strictPort: false,
  },
  preview: {
    port: 4173,
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
});
