import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function spaRouteFallbacks() {
  return {
    name: 'deadlift-spa-route-fallbacks',
    closeBundle() {
      const distDir = join(process.cwd(), 'dist');
      const indexFile = join(distDir, 'index.html');
      if (!existsSync(indexFile)) return;

      for (const route of ['auth/callback', 'member', 'member/check-in']) {
        const routeDir = join(distDir, route);
        mkdirSync(routeDir, { recursive: true });
        copyFileSync(indexFile, join(routeDir, 'index.html'));
      }
      copyFileSync(indexFile, join(distDir, '404.html'));
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), spaRouteFallbacks()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (
            normalized.includes('/node_modules/react/') ||
            normalized.includes('/node_modules/react-dom/') ||
            normalized.includes('/node_modules/scheduler/')
          ) {
            return 'vendor-react';
          }
          if (normalized.includes('/node_modules/qrcode/')) {
            return 'vendor-qr';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    // Matches Backend identityservice dev CORS and Cognito CallbackURLs
    port: 5173,
    strictPort: true,
  },
});
