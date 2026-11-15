import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

/**
 * Real rejim — standart holat HAQIQIY NestJS backendga ulanadi (Vite proksi
 * yoki `VITE_API_URL` orqali). Mock (MSW) FAQAT ikki shart birga bajarilsa
 * yoqiladi: dev serverida ishlayapmiz (`import.meta.env.DEV`) VA ataylab
 * `VITE_USE_MOCK=true` qilingan. Shu tufayli production build (`vite build`)
 * paytida bu shart statik ravishda `false`ga aylanadi va mock kodi
 * (`./mocks/browser`, `./mocks/handlers`) butunlay bundledan chiqarib
 * tashlanadi (dead-code elimination) — demo/mock kod prodga TUSHMAYDI.
 */
async function bootstrap() {
  if (import.meta.env.DEV && import.meta.env.VITE_USE_MOCK === 'true') {
    const { startMockServer } = await import('./mocks/browser');
    await startMockServer();
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void bootstrap();
