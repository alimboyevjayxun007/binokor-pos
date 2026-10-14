import { describe, expect, it } from 'vitest';
import { slugify, uniqueSlug } from './slug.util.js';

describe('slugify', () => {
  it("o'zbekcha apostrofni (') olib tashlaydi", () => {
    expect(slugify("G'isht va bloklar")).toBe('gisht-va-bloklar');
  });

  it("bo'shliqlarni chiziqchaga aylantiradi", () => {
    expect(slugify('Qurilish aralashmalari')).toBe('qurilish-aralashmalari');
  });

  it('katta harflarni kichik harfga aylantiradi', () => {
    expect(slugify('METALL BUYUMLAR')).toBe('metall-buyumlar');
  });

  it("qiyshiq qo'shtirnoq (U+2019) variantini ham olib tashlaydi", () => {
    expect(slugify('Bo’lim nomi')).toBe('bolim-nomi');
  });
});

describe('uniqueSlug', () => {
  it("band bo'lmagan slug o'zgarishsiz qaytadi", () => {
    expect(uniqueSlug('sement', [])).toBe('sement');
  });

  it("takroriy slug'ga -2 qo'shadi", () => {
    expect(uniqueSlug('sement', ['sement'])).toBe('sement-2');
  });

  it("ketma-ket takrorlarda keyingi bo'sh raqamni tanlaydi", () => {
    expect(uniqueSlug('sement', ['sement', 'sement-2'])).toBe('sement-3');
  });
});
