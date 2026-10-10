import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

/**
 * 2-bosqichda backend hali yo'q — so'rovlarga MSW (Mock Service Worker)
 * javob beradi. 4-bosqichda `VITE_USE_MOCK=false` qilinsa, aynan o'sha
 * so'rovlar Vite proxy orqali haqiqiy NestJS serveriga ketadi.
 */
async function bootstrap() {
  if (import.meta.env.VITE_USE_MOCK !== 'false') {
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
