import { defineConfig } from 'vite';

// GitHub Pages deploys this repository under /suara-co/.
// Local development and other hosts keep the root path by default.
export default defineConfig({
  base: process.env.VITE_BASE || (process.env.GITHUB_ACTIONS ? '/suara-co/' : '/'),
  build: {
    target: 'esnext',
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false
  },
  optimizeDeps: {
    exclude: ['onnxruntime-web']
  }
});
