import { defineConfig } from 'vite';
export default defineConfig({
  server: {
    port: 5175,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:4174', changeOrigin: false },
      '/uploads': { target: 'http://127.0.0.1:4174', changeOrigin: false }
    }
  }
});
