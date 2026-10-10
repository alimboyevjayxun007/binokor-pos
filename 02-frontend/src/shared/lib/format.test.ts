/**
 * Formatlash funksiyalari testlari.
 *
 * Bu funksiyalar butun ilova bo'ylab ishlatiladi — narx, sana va miqdor
 * noto'g'ri ko'rsatilsa, foydalanuvchi xato qaror qabul qiladi. Shuning uchun
 * ular alohida sinovdan o'tkaziladi.
 */
import { describe, expect, it } from 'vitest';
import {
  formatDate, formatDateTime, formatMoney, formatMoneyShort, formatNumber,
  formatPhone, formatQuantity, formatRelative, formatTime, initials, toInputDate,
} from './format';

/** Funksiyalar uzilmas bo'sh joy (U+00A0) ishlatadi — tekshirishda ham shunday. */
const NBSP = ' ';

describe('formatNumber', () => {
  it('mingliklarni uzilmas bo‘sh joy bilan ajratadi', () => {
    expect(formatNumber(1_250_000)).toBe(`1${NBSP}250${NBSP}000`);
    expect(formatNumber(999)).toBe('999');
    expect(formatNumber(1000)).toBe(`1${NBSP}000`);
  });

  it('manfiy sonni tipografik minus bilan ko‘rsatadi', () => {
    expect(formatNumber(-4500)).toBe(`−4${NBSP}500`);
  });

  it('kasr qismini vergul bilan yozadi', () => {
    expect(formatNumber(12.5, 1)).toBe('12,5');
  });

  it('noto‘g‘ri qiymatda chiziqcha qaytaradi', () => {
    expect(formatNumber(Number.NaN)).toBe('—');
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('—');
  });
});

describe('formatMoney', () => {
  it("summaga so'm qo'shadi", () => {
    expect(formatMoney(48_000)).toBe(`48${NBSP}000${NBSP}so'm`);
    expect(formatMoney(1_250_000)).toBe(`1${NBSP}250${NBSP}000${NBSP}so'm`);
  });

  it('nolni ham to‘g‘ri ko‘rsatadi', () => {
    expect(formatMoney(0)).toBe(`0${NBSP}so'm`);
  });
});

describe('formatMoneyShort', () => {
  it('yirik summalarni qisqartiradi', () => {
    expect(formatMoneyShort(48_320_000)).toBe(`48,3${NBSP}mln`);
    expect(formatMoneyShort(1_284_500_000)).toBe(`1,3${NBSP}mlrd`);
    expect(formatMoneyShort(48_000)).toBe(`48${NBSP}ming`);
    expect(formatMoneyShort(850)).toBe('850');
  });
});

describe('formatQuantity', () => {
  it('butun miqdorda kasr ko‘rsatmaydi', () => {
    expect(formatQuantity(40, 'qop')).toBe(`40${NBSP}qop`);
  });

  it('kasrli miqdorni ko‘rsatadi', () => {
    expect(formatQuantity(1.5, 'm³')).toBe(`1,5${NBSP}m³`);
  });

  it('birliksiz ham ishlaydi', () => {
    expect(formatQuantity(240)).toBe('240');
  });
});

describe('sana formatlari', () => {
  const sample = new Date(2026, 9, 9, 14, 35); // 09.10.2026 14:35 (mahalliy vaqt)

  it('sanani DD.MM.YYYY ko‘rinishida beradi', () => {
    expect(formatDate(sample)).toBe('09.10.2026');
  });

  it('vaqtni HH:MM ko‘rinishida beradi', () => {
    expect(formatTime(sample)).toBe('14:35');
  });

  it('sana va vaqtni birga beradi', () => {
    expect(formatDateTime(sample)).toBe('09.10.2026 14:35');
  });

  it('input uchun YYYY-MM-DD beradi', () => {
    expect(toInputDate(sample)).toBe('2026-10-09');
  });

  it('bo‘sh qiymatda chiziqcha qaytaradi', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate(undefined)).toBe('—');
    expect(formatDate('buzuq-sana')).toBe('—');
  });
});

describe('formatRelative', () => {
  const now = new Date(2026, 9, 9, 12, 0);

  it('daqiqa, soat va kunni o‘zbekcha yozadi', () => {
    expect(formatRelative(new Date(2026, 9, 9, 11, 35), now)).toBe('25 daqiqa oldin');
    expect(formatRelative(new Date(2026, 9, 9, 10, 0), now)).toBe('2 soat oldin');
    expect(formatRelative(new Date(2026, 9, 8, 12, 0), now)).toBe('kecha');
    expect(formatRelative(new Date(2026, 9, 6, 12, 0), now)).toBe('3 kun oldin');
  });

  it('bir daqiqadan kam vaqtni "hozirgina" deb beradi', () => {
    expect(formatRelative(new Date(2026, 9, 9, 11, 59, 40), now)).toBe('hozirgina');
  });
});

describe('initials', () => {
  it('ism va familiyadan bosh harflarni oladi', () => {
    expect(initials('Alimboyev Jayxun')).toBe('AJ');
    expect(initials('Qodirova Dilnoza')).toBe('QD');
  });

  it('tirnoqli korxona nomini ham ishlaydi', () => {
    expect(initials('"Mega Qurilish" MChJ')).toBe('MQ');
  });

  it('bitta so‘zdan bitta harf oladi', () => {
    expect(initials('Binokor')).toBe('B');
  });
});

describe('formatPhone', () => {
  it('O‘zbekiston raqamini bo‘laklarga ajratadi', () => {
    expect(formatPhone('+998901234567')).toBe('+998 90 123 45 67');
    expect(formatPhone('998901234567')).toBe('+998 90 123 45 67');
  });

  it('boshqa formatni o‘zgartirmaydi', () => {
    expect(formatPhone('+7 495 000 00 00')).toBe('+7 495 000 00 00');
  });

  it('bo‘sh qiymatda chiziqcha qaytaradi', () => {
    expect(formatPhone(null)).toBe('—');
  });
});
