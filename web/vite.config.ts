import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: true,
    port: 5178,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8785',
        changeOrigin: true,
      },
    },
  },
});
