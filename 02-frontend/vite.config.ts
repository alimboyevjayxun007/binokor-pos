import { existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

/**
 * Real rejim (brief A-bo'lim 1-band): `public/mockServiceWorker.js` faqat
 * dev/demo rejimida kerak (MSW uchun). Production buildga u umuman
 * TUSHMASLIGI kerak — Vite `publicDir` ichidagi hamma faylni avtomatik
 * `dist/` ga ko'chirgani uchun, build tugagach shu bitta faylni olib
 * tashlaymiz (boshqa ishlab chiqarilgan fayllarga tegmaymiz).
 */
function stripMockServiceWorker(): Plugin {
  return {
    name: 'strip-mock-service-worker',
    apply: 'build',
    closeBundle() {
      const root = fileURLToPath(new URL('.', import.meta.url));
      const target = resolve(root, 'dist/mockServiceWorker.js');
      if (existsSync(target)) rmSync(target);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), stripMockServiceWorker()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    // 3-bosqichda NestJS backend shu manzilda ko'tariladi. Mock API o'chirilganda
    // so'rovlar shu proxy orqali haqiqiy serverga ketadi.
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
    },
  },
});
