import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Matches Backend identityservice dev CORS and Cognito CallbackURLs
    port: 5173,
    strictPort: true,
  },
});
