/**
 * SEC-01 (ACCEPTANCE.md, B-bo'lim) — ro'yxatdan o'tish formasi `role`
 * maydonini yubormaydi (Select olib tashlangan), rozilik checkbox'i
 * `/privacy`ga bog'langan va majburiy, token qaytmaganda (production
 * `pending` javobi) foydalanuvchi aniq xabar bilan `/login`ga yo'naltiriladi.
 *
 * `vi.resetModules()` ATAYLAB ishlatilmaydi: `RegisterPage.tsx`
 * `react-router-dom`dan `Link`/`useNavigate` import qiladi, modul kesh
 * tozalanib qayta dinamik import qilinsa, test faylidagi statik
 * `MemoryRouter` bilan boshqa (yangi) `react-router-dom` nusxasi
 * o'rtasida "ikki nusxali paket" muammosi paydo bo'ladi — Router
 * konteksti tanilmay, `useNavigate()` ishlamay qoladi.
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const navigateMock = vi.fn();
const registerMock = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => navigateMock };
});

vi.mock('./auth.store', () => ({
  useAuth: (selector: (s: { register: typeof registerMock }) => unknown) => selector({ register: registerMock }),
}));

vi.mock('@/shared/lib/api', () => ({
  apiErrorMessage: () => 'xato',
}));

import RegisterPage from './RegisterPage';

function renderPage() {
  render(<MemoryRouter><RegisterPage /></MemoryRouter>);
}

beforeEach(() => {
  registerMock.mockReset();
  navigateMock.mockClear();
});

describe('RegisterPage — SEC-01 regress tuzatish', () => {
  it('"Rol" tanlash maydoni YO\'Q', () => {
    renderPage();
    expect(screen.queryByLabelText('Rol')).not.toBeInTheDocument();
    expect(screen.queryByText('Administrator')).not.toBeInTheDocument();
  });

  it('Maxfiylik siyosatiga havola /privacy ga boradi', () => {
    renderPage();
    const link = screen.getByRole('link', { name: 'Maxfiylik siyosati' });
    expect(link).toHaveAttribute('href', '/privacy');
  });

  it('rozilik checkbox belgilanmaguncha "Hisob yaratish" tugmasi o\'chiq', async () => {
    renderPage();
    const submitButton = screen.getByRole('button', { name: 'Hisob yaratish' });
    expect(submitButton).toBeDisabled();

    const user = userEvent.setup();
    const checkbox = screen.getByRole('checkbox');
    await user.click(checkbox);
    expect(submitButton).not.toBeDisabled();
  });

  it('register() ga role maydoni YUBORILMAYDI', async () => {
    registerMock.mockResolvedValue({ pending: false });
    renderPage();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('F.I.Sh.'), 'Test Foydalanuvchi');
    await user.type(screen.getByLabelText('Email'), 'test@binokor.uz');
    await user.type(screen.getByLabelText('Parol'), 'Parol123');
    await user.type(screen.getByLabelText('Parolni tasdiqlash'), 'Parol123');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Hisob yaratish' }));

    await waitFor(() => expect(registerMock).toHaveBeenCalledTimes(1));
    const payload = registerMock.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty('role');
    expect(payload.email).toBe('test@binokor.uz');

    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/'));
  });

  it('token qaytmasa (pending), /login ga aniq xabar bilan yo\'naltiradi', async () => {
    registerMock.mockResolvedValue({ pending: true, message: 'Hisobingiz yaratildi, administrator tasdiqlashini kuting.' });
    renderPage();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('F.I.Sh.'), 'Test Foydalanuvchi');
    await user.type(screen.getByLabelText('Email'), 'test2@binokor.uz');
    await user.type(screen.getByLabelText('Parol'), 'Parol123');
    await user.type(screen.getByLabelText('Parolni tasdiqlash'), 'Parol123');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Hisob yaratish' }));

    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/login', { replace: true }));
  });
});
