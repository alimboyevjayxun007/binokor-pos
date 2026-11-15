import { describe, expect, it } from 'vitest';
import { extractBarcode, isScannerSequence, MAX_KEY_INTERVAL_MS, MIN_BARCODE_LENGTH } from './barcode-scanner.util';

function seq(digits: string, intervalMs: number, startTime = 0): { key: string; time: number }[] {
  return digits.split('').map((key, i) => ({ key, time: startTime + i * intervalMs }));
}

describe('isScannerSequence — POS-01 skaner-detektsiya', () => {
  it('tez (<50ms) va 8+ raqamli ketma-ketlik — skaner deb topiladi', () => {
    const buffer = seq('47801234567', 10);
    expect(buffer.length).toBeGreaterThanOrEqual(MIN_BARCODE_LENGTH);
    expect(isScannerSequence(buffer)).toBe(true);
  });

  it("chekka holat — 8 dan kam uzunlik (masalan 6-7 raqam) skaner deb HISOBLANMAYDI", () => {
    const buffer = seq('123456', 10); // 6 raqam
    expect(isScannerSequence(buffer)).toBe(false);
  });

  it("qo'lda sekin kiritish (interval >= 50ms) — skaner EMAS, oddiy qidiruv matni", () => {
    const buffer = seq('47801234567', MAX_KEY_INTERVAL_MS + 20);
    expect(isScannerSequence(buffer)).toBe(false);
  });

  it("mahsulot nomidagi raqamlar bilan adashtirmaslik — harf aralashsa skaner EMAS", () => {
    const buffer = [...seq('4780123', 10), { key: 'a', time: 100 }];
    expect(isScannerSequence(buffer)).toBe(false);
  });

  it('bo\'sh bufer — false', () => {
    expect(isScannerSequence([])).toBe(false);
  });

  it('extractBarcode — bufer belgilaridan to\'g\'ri matn yig\'adi', () => {
    const buffer = seq('4780123456789', 5);
    expect(extractBarcode(buffer)).toBe('4780123456789');
  });
});
