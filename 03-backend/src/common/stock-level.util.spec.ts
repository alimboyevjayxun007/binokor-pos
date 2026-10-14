/**
 * Qoldiq darajasi qoidasining testlari.
 *
 * Bu qoida uch joyda ishlatiladi (`products`, `stock`, `reports`), shuning
 * uchun u yagona fayldan keladi va shu yerda sinaladi. Ilgari har bir modul
 * o'z nusxasiga ega edi va ular bir-biridan farq qilib qolgan edi.
 */
import { describe, expect, it } from 'vitest';
import {
  CRITICAL_STOCK_SQL, productStockLevel, warehouseStockLevel, worstOf,
} from './stock-level.util.js';

describe('warehouseStockLevel — bitta ombor', () => {
  it('qoldiq minimaldan kam bo‘lsa KRITIK', () => {
    expect(warehouseStockLevel(18, 100)).toBe('KRITIK');
    expect(warehouseStockLevel(0, 50)).toBe('KRITIK');
  });

  it('qoldiq aynan minimalga teng bo‘lsa ham KRITIK (chegara qiymati)', () => {
    expect(warehouseStockLevel(100, 100)).toBe('KRITIK');
  });

  it('minimaldan 25% gacha yuqori bo‘lsa KAM', () => {
    expect(warehouseStockLevel(110, 100)).toBe('KAM');
    // Aynan 1.25 chegarasi ham KAM ga kiradi
    expect(warehouseStockLevel(125, 100)).toBe('KAM');
  });

  it('25% dan ko‘p bo‘lsa YETARLI', () => {
    expect(warehouseStockLevel(126, 100)).toBe('YETARLI');
    expect(warehouseStockLevel(1000, 100)).toBe('YETARLI');
  });

  it('minimal belgilanmagan bo‘lsa (0) hech qachon KRITIK emas', () => {
    // Menejer chegara qo'ymagan — tizimda ogohlantirishga asos yo'q
    expect(warehouseStockLevel(0, 0)).toBe('YETARLI');
    expect(warehouseStockLevel(5, 0)).toBe('YETARLI');
  });

  it('manfiy minimal ham belgilanmagan deb qaraladi', () => {
    expect(warehouseStockLevel(0, -10)).toBe('YETARLI');
  });

  it('kasrli qoldiq bilan ishlaydi', () => {
    expect(warehouseStockLevel(49.999, 50)).toBe('KRITIK');
    expect(warehouseStockLevel(50.001, 50)).toBe('KAM');
  });
});

describe('worstOf — eng yomon daraja', () => {
  it('ro‘yxatdan eng yomonini tanlaydi', () => {
    expect(worstOf(['YETARLI', 'KRITIK', 'KAM'])).toBe('KRITIK');
    expect(worstOf(['YETARLI', 'KAM'])).toBe('KAM');
    expect(worstOf(['YETARLI', 'YETARLI'])).toBe('YETARLI');
  });

  it('bo‘sh ro‘yxatda YETARLI qaytaradi', () => {
    expect(worstOf([])).toBe('YETARLI');
  });
});

describe('productStockLevel — mahsulotning umumiy holati', () => {
  it('bitta filialda tugagan bo‘lsa, boshqasida ko‘p bo‘lsa ham KRITIK', () => {
    // Aynan shu holat 2-bosqichda xato sifatida topilgan edi: yig'indi
    // (20+235+115=370) minimaldan (100) katta, lekin Markaziy omborda 20 ta
    expect(productStockLevel([20, 235, 115], 100)).toBe('KRITIK');
  });

  it('hamma omborda yetarli bo‘lsa YETARLI', () => {
    expect(productStockLevel([500, 400, 300], 100)).toBe('YETARLI');
  });

  it('biri KAM bo‘lsa KAM qaytaradi', () => {
    expect(productStockLevel([110, 400, 300], 100)).toBe('KAM');
  });

  it('ombor qatorlari umuman bo‘lmasa KRITIK (mahsulot hech qayerda yo‘q)', () => {
    expect(productStockLevel([], 100)).toBe('KRITIK');
  });

  it('minimal belgilanmagan bo‘lsa, ombor bo‘lmasa ham YETARLI', () => {
    expect(productStockLevel([], 0)).toBe('YETARLI');
    expect(productStockLevel([0, 0, 0], 0)).toBe('YETARLI');
  });
});

describe('CRITICAL_STOCK_SQL — SQL varianti bir xil qoidani ifodalaydi', () => {
  it('minimal belgilangan bo‘lishini talab qiladi', () => {
    expect(CRITICAL_STOCK_SQL).toContain('p.min_stock > 0');
  });

  it('qoldiqni minimal bilan solishtiradi', () => {
    expect(CRITICAL_STOCK_SQL).toContain('s.quantity <= p.min_stock');
  });
});
