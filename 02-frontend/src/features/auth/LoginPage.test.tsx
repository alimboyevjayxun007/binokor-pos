/**
 * LoginPage — demo hisob/parol ko'rsatmalari FAQAT mock rejimida chiqishini
 * tekshiradi (brief A-bo'lim 1-band: "real rejim").
 *
 * `IS_MOCK_MODE` qiymati `@/shared/lib/api` dan keladi — shu modulni har bir
 * testda qayta mock qilib (`vi.doMock` + `vi.resetModules`), real/mock
 * rejimlarning IKKISINI HAM deterministik tekshiramiz (haqiqiy
 * `import.meta.env` ga tayanmasdan).
 */
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const loginMock = vi.fn();

beforeEach(() => {
  vi.resetModules();
  vi.doMock('@/features/auth/auth.store', () => ({
    useAuth: (selector: (s: { login: typeof loginMock }) => unknown) => selector({ login: loginMock }),
  }));
});

afterEach(() => {
  vi.doUnmock('@/shared/lib/api');
  vi.doUnmock('@/features/auth/auth.store');
});

describe('LoginPage — real rejim (IS_MOCK_MODE=false)', () => {
  beforeEach(() => {
    vi.doMock('@/shared/lib/api', () => ({
      IS_MOCK_MODE: false,
      apiErrorMessage: () => 'xato',
    }));
  });

  it('demo hisoblar panelini va demo tugmasini KO\'RSATMAYDI', async () => {
    const { default: LoginPage } = await import('./LoginPage');
    render(<MemoryRouter><LoginPage /></MemoryRouter>);

    expect(screen.queryByText('Demo hisoblar')).not.toBeInTheDocument();
    expect(screen.queryByText('Demo hisob bilan kirish')).not.toBeInTheDocument();
    // Email maydoni bo'sh boshlanishi kerak — hech qanday hisob ko'rsatma sifatida chiqmaydi
    expect(screen.getByLabelText('Email')).toHaveValue('');
  });
});

describe('LoginPage — mock rejim (IS_MOCK_MODE=true)', () => {
  beforeEach(() => {
    vi.doMock('@/shared/lib/api', () => ({
      IS_MOCK_MODE: true,
      apiErrorMessage: () => 'xato',
    }));
  });

  it("demo hisoblar panelini va demo tugmasini KO'RSATADI", async () => {
    const { default: LoginPage } = await import('./LoginPage');
    render(<MemoryRouter><LoginPage /></MemoryRouter>);

    expect(screen.getByText('Demo hisoblar')).toBeInTheDocument();
    expect(screen.getByText('Demo hisob bilan kirish')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue('admin@binokor.uz');
  });
});
