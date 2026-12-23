import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { relay } from './server/relay.mjs';

// The vision runtime is served from our own origin so the game never calls a third party.
const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const from = path('node_modules/@mediapipe/tasks-vision/wasm');
const to = path('public/wasm');
mkdirSync(to, { recursive: true });
for (const f of ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) {
  if (!existsSync(`${to}/${f}`)) copyFileSync(`${from}/${f}`, `${to}/${f}`);
}

// Lets phones that open the same address find each other for 1v1.
const nearby = (): Plugin => ({
  name: 'nearby',
  configureServer(s) { s.middlewares.use(relay()); },
  configurePreviewServer(s) { s.middlewares.use(relay()); },
});

// `--mode web` builds for play.divyanshupatel.com/shoot-or-die. The output keeps that folder, so every address is the
// same on this project's own domain and on the main site that forwards to it.
const PUBLIC_PATH = '/shoot-or-die';
const installable = (): Plugin => ({
  name: 'installable',
  writeBundle({ dir }) {
    const file = `${dir}/manifest.webmanifest`;
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), id: PUBLIC_PATH, start_url: PUBLIC_PATH, scope: PUBLIC_PATH }));
  },
});

export default defineConfig(({ mode }) => ({
  base: mode === 'web' ? `${PUBLIC_PATH}/` : './',
  // Phones only open the camera on https, so dev and preview use a self-signed certificate.
  plugins: mode === 'web' ? [installable()] : mode === 'test' ? [nearby()] : [basicSsl(), nearby()],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 900, ...(mode === 'web' && { outDir: `site${PUBLIC_PATH}`, emptyOutDir: true }) },
}));
