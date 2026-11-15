/**
 * POS-05 (ACCEPTANCE.md, E-bo'lim) — fiskal holat belgisi to'g'ri
 * yorliq/rang bilan ko'rsatilishi. Komponent `shared/ui/Badge.tsx`da
 * (boshqa domen belgilari — `StockLevelBadge` va h.k. bilan BIR XIL joyda),
 * bu test esa POS-05 doirasida qayd etilgan.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FiscalStatusBadge } from '@/shared/ui';
import { FISCAL_STATUSES } from '@/shared/types/domain';

describe('FiscalStatusBadge — POS-05', () => {
  it("SOZLANMAGAN holatini o'qiladigan matn bilan ko'rsatadi (hech qachon 'muvaffaqiyatli' deb yolg'on ko'rsatmaydi)", () => {
    render(<FiscalStatusBadge value="SOZLANMAGAN" />);
    expect(screen.getByText(/sozlanmagan/i)).toBeInTheDocument();
  });

  it('barcha holatlar uchun yiqilmasdan render qiladi', () => {
    for (const status of FISCAL_STATUSES) {
      const { unmount } = render(<FiscalStatusBadge value={status} />);
      unmount();
    }
  });

  it("MUVAFFAQIYATLI holatini aniq ko'rsatadi (XATOLIK/KUTILMOQDA bilan aralashmaydi)", () => {
    render(<FiscalStatusBadge value="MUVAFFAQIYATLI" />);
    expect(screen.getByText(/tasdiqlangan/i)).toBeInTheDocument();
  });
});
