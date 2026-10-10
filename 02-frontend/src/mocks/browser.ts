/**
 * MSW ishga tushirish.
 *
 * Service Worker fayli `public/mockServiceWorker.js` — u `npx msw init` bilan
 * yaratilgan va repoga qo'shilgan. `onUnhandledRequest: 'bypass'` — statik
 * fayllar va shriftlar ogohlantirish chiqarmasligi uchun.
 */
import { setupWorker } from 'msw/browser';
import { handlers } from './handlers';

export const worker = setupWorker(...handlers);

export async function startMockServer() {
  await worker.start({
    onUnhandledRequest: 'bypass',
    quiet: true,
    serviceWorker: { url: '/mockServiceWorker.js' },
  });
  // eslint-disable-next-line no-console
  console.info('%cBINOKOR', 'font-weight:700', 'mock API ishga tushdi (2-bosqich)');
}
