import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cloudflare } from '@cloudflare/vite-plugin';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const srcDir = fileURLToPath(new URL('./src', import.meta.url));
const { dependencies = {} } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
);
const NOT_PREBUNDLED = new Set([
  'react',
  'react-dom',
  '@tanstack/react-start',
  '@tanstack/react-router',
  '@tanstack/react-router-ssr-query',
  'tailwindcss-animate',
]);
const PREBUNDLE = Object.keys(dependencies).filter((name) => !NOT_PREBUNDLED.has(name));

export default defineConfig({
  // jsconfig.json paths are editor hints; Vite needs this runtime alias explicitly.
  resolve: {
    alias: {
      '@': srcDir,
    },
  },
  optimizeDeps: { include: PREBUNDLE },
  environments: { ssr: { optimizeDeps: { include: PREBUNDLE } } },
  plugins: [
    cloudflare({ viteEnvironment: { name: 'ssr' }, inspectorPort: false }),
    tanstackStart({ srcDirectory: 'src' }),
    react(),
  ],
});
