import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Supports both local dev ('/') and GitHub Pages subpaths ('/repo-name/').
const base = process.env.VITE_BASE_PATH || '/';

export default defineConfig({
  base,
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
