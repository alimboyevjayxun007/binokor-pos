/**
 * Maxfiylik siyosati sahifasi (ACCEPTANCE.md, B-bo'lim) — route mavjud,
 * O'RQ-547 bo'yicha 8 ta majburiy bo'lim matnda bor.
 */
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import PrivacyPage from './PrivacyPage';

function renderPage() {
  render(<MemoryRouter><PrivacyPage /></MemoryRouter>);
}

describe("PrivacyPage — O'RQ-547 majburiy bo'limlar", () => {
  it('sahifa sarlavhasi ko\'rinadi', () => {
    renderPage();
    expect(screen.getByText('Maxfiylik siyosati')).toBeInTheDocument();
  });

  it.each([
    [1, "Kim yig'adi"],
    [2, 'Qaysi ma\'lumotlar yig\'iladi'],
    [3, 'Ishlatish maqsadi'],
    [4, 'Saqlash muddati'],
    [5, "Kim ko'radi"],
    [6, 'Foydalanuvchi huquqlari'],
    [7, 'Rozilik'],
    [8, 'Murojaat kontakti'],
  ])('%d-band ("%s") matnda bor', (n, heading) => {
    renderPage();
    expect(screen.getByText(`${n}. ${heading}`)).toBeInTheDocument();
  });

  it('audit jurnali va uning 3 yillik saqlash muddati haqida band bor (soha mutaxassisi auditi, A++ 5-band)', () => {
    renderPage();
    expect(screen.getByText(/audit jurnalida/)).toBeInTheDocument();
    expect(screen.getByText(/3 yil/)).toBeInTheDocument();
  });

  it('SA-10 — SUPERADMINning audit jurnaliga to\'liq kirishi va kundalik mijoz/mahsulot ma\'lumotiga KIRMASLIGI haqida band bor', () => {
    renderPage();
    expect(screen.getByText(/Platforma darajasidagi administrator \(SUPERADMIN\)/)).toBeInTheDocument();
    expect(screen.getByText(/u do'konning kundalik mijoz\/mahsulot ma'lumotiga/)).toBeInTheDocument();
  });

  it('yuridik maslahat emasligi haqida eslatma bor', () => {
    renderPage();
    expect(screen.getByText(/yuridik maslahat hisoblanmaydi/)).toBeInTheDocument();
  });

  it("kirish va ro'yxatdan o'tish sahifalariga havolalar bor", () => {
    renderPage();
    expect(screen.getByRole('link', { name: 'Kirish sahifasiga qaytish' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: "Ro'yxatdan o'tish" })).toHaveAttribute('href', '/register');
  });
});
