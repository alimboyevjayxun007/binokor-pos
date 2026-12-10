import { describe, expect, it } from 'vitest';
import { EscPosBuilder, INIT, PARTIAL_CUT, buildTestReceipt, encodeText, formatReceiptDate } from './escpos.util.js';

describe('escpos.util', () => {
  it('INIT is ESC @ and PARTIAL_CUT is GS V 66 0', () => {
    expect([...INIT]).toEqual([0x1b, 0x40]);
    expect([...PARTIAL_CUT]).toEqual([0x1d, 0x56, 0x42, 0x00]);
  });

  it('encodes ASCII as is, maps Uzbek apostrophes to an ASCII quote and other characters to ?', () => {
    expect(encodeText('Kassa 1')).toEqual([...Buffer.from('Kassa 1', 'ascii')]);
    expect(Buffer.from(encodeText('Oʻzbekiston Gʼ’')).toString('ascii')).toBe("O'zbekiston G''");
    expect(Buffer.from(encodeText('Чек\t№')).toString('ascii')).toBe('?????');
  });

  it('builder emits alignment, lines with LF, feed and cut', () => {
    const bytes = [...new EscPosBuilder().init().align('center').line('A').feed(3).cut().build()];
    expect(bytes).toEqual([0x1b, 0x40, 0x1b, 0x61, 0x01, 0x41, 0x0a, 0x1b, 0x64, 0x03, 0x1d, 0x56, 0x42, 0x00]);
  });

  it('formats the receipt date in Tashkent time', () => {
    expect(formatReceiptDate(new Date('2026-12-10T09:05:00Z'))).toBe('2026-12-10 14:05');
  });

  it('test receipt starts with init, contains the fixed texts and ends with a partial cut', () => {
    const receipt = buildTestReceipt({
      registerName: 'Kassa 1', warehouseName: 'Markaziy', paperWidth: 58, printedAt: new Date('2026-12-10T09:05:00Z'),
    });
    expect([...receipt.subarray(0, 2)]).toEqual([0x1b, 0x40]);
    expect([...receipt.subarray(-4)]).toEqual([0x1d, 0x56, 0x42, 0x00]);
    const text = receipt.toString('latin1');
    for (const part of ['BINOKOR POS', 'Sinov cheki', 'Kassa: Kassa 1', 'Ombor: Markaziy', '2026-12-10 14:05']) {
      expect(text).toContain(part);
    }
    expect(text).toContain(`\n${'-'.repeat(32)}\n`);
  });
});
