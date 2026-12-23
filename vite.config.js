import { defineConfig } from 'vite';

export default defineConfig({
  base: '/racing-game/',
  server: { port: 5173, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
});
