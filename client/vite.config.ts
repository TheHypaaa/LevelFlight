import { defineConfig } from 'vite';
import { buildId } from '../server/src/build.ts';
import { pack } from './pack.ts';

export default defineConfig(({ command }) => ({
  base: './',
  server: { port: 5173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  plugins: [pack()],
  // Tells the match server's version from this one. See buildId.
  define: { 'import.meta.env.VITE_BUILD': JSON.stringify(command === 'build' ? buildId() : '') },
}));
