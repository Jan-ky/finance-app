import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' keeps asset paths relative, so the built dist/ folder works from any location
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5182 },
});
