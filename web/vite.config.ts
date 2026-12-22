import vue from '@vitejs/plugin-vue';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { serviceWorker } from './sw-plugin.ts';

export default defineConfig(({ command, mode }) => {
  // A build without the client ID would publish an app that cannot sign in.
  if (command === 'build' && !loadEnv(mode, import.meta.dirname).VITE_GOOGLE_CLIENT_ID)
    throw new Error('Falta VITE_GOOGLE_CLIENT_ID en web/.env.local (ver env.example).');

  return {
    base: '/app/',
    plugins: [vue(), serviceWorker()],
    // Only docs/app/: the rest of docs/ is the landing page.
    build: { outDir: '../docs/app', emptyOutDir: true },
    // Google only accepts the registered origin, so never drift to another port.
    // The fonts are the desktop app's, one level up.
    server: { port: 5173, strictPort: true, fs: { allow: ['..'] } },
    test: { include: ['src/**/*.test.ts'] },
  };
});
