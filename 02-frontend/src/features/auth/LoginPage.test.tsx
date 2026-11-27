/**
 * LoginPage — demo hisob/parol ko'rsatmalari FAQAT mock rejimida chiqishini
 * tekshiradi (brief A-bo'lim 1-band: "real rejim").
 *
 * `IS_MOCK_MODE` qiymati `@/shared/lib/api` dan keladi — shu modulni har bir
 * testda qayta mock qilib (`vi.doMock` + `vi.resetModules`), real/mock
 * rejimlarning IKKISINI HAM deterministik tekshiramiz (haqiqiy
 * `import.meta.env` ga tayanmasdan).
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const loginMock = vi.fn();
const selectStoreMock = vi.fn();

beforeEach(() => {
  vi.resetModules();
  loginMock.mockReset();
  selectStoreMock.mockReset();
  vi.doMock('@/features/auth/auth.store', () => ({
    useAuth: (selector: (s: { login: typeof loginMock; selectStore: typeof selectStoreMock }) => unknown) =>
      selector({ login: loginMock, selectStore: selectStoreMock }),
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

/**
 * SA-06 (A.5, SA-PANEL-SPEC.md) — ko'p-do'konli foydalanuvchi uchun
 * do'kon tanlash modali. `login()` endi UCH xil natija qaytaradi
 * (`LoginResult` — `auth.store.ts`) — bu yerda faqat LoginPage'ning shu
 * natijalarga qanday reaksiya qilishi sinaladi (`login()`ning ICHKI
 * tarmoqlanishi `auth.store.test.ts`da EMAS, chunki hozircha bunday fayl
 * yo'q — mavjud loyihada auth.store uchun alohida unit test yo'q, faqat
 * LoginPage orqali integratsion sinaladi, BIR XIL metodologiya).
 */
describe('LoginPage — SA-06 do\'kon tanlash modali', () => {
  beforeEach(() => {
    vi.doMock('@/shared/lib/api', () => ({
      IS_MOCK_MODE: false,
      apiErrorMessage: () => 'xato',
    }));
  });

  async function submitLoginForm() {
    const { default: LoginPage } = await import('./LoginPage');
    render(<MemoryRouter><LoginPage /></MemoryRouter>);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), 'kop.dokon@binokor.uz');
    await user.type(screen.getByLabelText('Parol'), 'Parol123!');
    await user.click(screen.getByRole('button', { name: 'Kirish' }));
    return user;
  }

  it('pending_store_selection natijasida modal ochiladi, do\'kon nomlari ko\'rinadi', async () => {
    loginMock.mockResolvedValue({
      status: 'pending_store_selection',
      stores: [{ id: 1, name: 'Chilonzor filiali' }, { id: 2, name: 'Yunusobod filiali' }],
      preAuthToken: 'pre-auth-token',
    });
    await submitLoginForm();

    expect(await screen.findByText("Do'konni tanlang")).toBeInTheDocument();
    expect(screen.getByText('Chilonzor filiali')).toBeInTheDocument();
    expect(screen.getByText('Yunusobod filiali')).toBeInTheDocument();
  });

  it('do\'kon tanlanganda selectStore(preAuthToken, storeId) chaqiriladi', async () => {
    loginMock.mockResolvedValue({
      status: 'pending_store_selection',
      stores: [{ id: 1, name: 'Chilonzor filiali' }],
      preAuthToken: 'pre-auth-token',
    });
    selectStoreMock.mockResolvedValue(undefined);
    const user = await submitLoginForm();

    await screen.findByText("Do'konni tanlang");
    await user.click(screen.getByText('Chilonzor filiali'));

    await waitFor(() => expect(selectStoreMock).toHaveBeenCalledWith('pre-auth-token', 1));
  });

  it('select-store 403 bersa, modal OCHIQ qoladi va xato ko\'rsatiladi', async () => {
    loginMock.mockResolvedValue({
      status: 'pending_store_selection',
      stores: [{ id: 1, name: 'Chilonzor filiali', is_active: false }],
      preAuthToken: 'pre-auth-token',
    });
    selectStoreMock.mockRejectedValue(new Error('403'));
    const user = await submitLoginForm();

    await screen.findByText("Do'konni tanlang");
    expect(screen.getByText('Nofaol')).toBeInTheDocument();
    await user.click(screen.getByText('Chilonzor filiali'));

    await waitFor(() => expect(screen.getByText('xato')).toBeInTheDocument());
    expect(screen.getByText("Do'konni tanlang")).toBeInTheDocument();
  });

  it('blocked natijasida (SA-05) aniq xabar ko\'rsatiladi, modal ochilMAYDI', async () => {
    loginMock.mockResolvedValue({ status: 'blocked', message: "Sizga hali hech qanday do'kon biriktirilmagan." });
    await submitLoginForm();

    expect(await screen.findByText("Sizga hali hech qanday do'kon biriktirilmagan.")).toBeInTheDocument();
    expect(screen.queryByText("Do'konni tanlang")).not.toBeInTheDocument();
  });

  it('1 do\'konli foydalanuvchi uchun REGRESS yo\'q — modal ochilmasdan "/" ga o\'tadi', async () => {
    loginMock.mockResolvedValue({ status: 'ok' });
    await submitLoginForm();

    await waitFor(() => expect(loginMock).toHaveBeenCalled());
    expect(screen.queryByText("Do'konni tanlang")).not.toBeInTheDocument();
  });
});
