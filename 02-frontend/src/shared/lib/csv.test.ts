import { describe, expect, it } from 'vitest';
import { buildCsv, csvFileName, type CsvColumn } from './csv';

interface Row {
  name: string;
  qty: number;
  note: string | null;
}

const columns: CsvColumn<Row>[] = [
  { header: 'Mahsulot', value: (r) => r.name },
  { header: 'Miqdor', value: (r) => r.qty },
  { header: 'Izoh', value: (r) => r.note },
];

describe('buildCsv', () => {
  it('sarlavha va qatorlarni nuqtali vergul bilan ajratadi', () => {
    const csv = buildCsv([{ name: 'Sement M400', qty: 40, note: null }], columns);
    const lines = csv.replace('﻿', '').split('\r\n');
    expect(lines[0]).toBe('Mahsulot;Miqdor;Izoh');
    expect(lines[1]).toBe('Sement M400;40;');
  });

  it('Excel UTF-8 ni tanishi uchun BOM qo‘yadi', () => {
    expect(buildCsv([], columns).startsWith('﻿')).toBe(true);
  });

  it('ajratgich va tirnoq bo‘lgan katakni tirnoqqa oladi', () => {
    const csv = buildCsv(
      [{ name: 'Taxta; eni 150', qty: 1, note: 'o‘lchami "katta"' }],
      columns,
    );
    const line = csv.replace('﻿', '').split('\r\n')[1];
    expect(line).toBe('"Taxta; eni 150";1;"o‘lchami ""katta"""');
  });

  it('qator uzilishini ham tirnoqqa oladi', () => {
    const csv = buildCsv([{ name: 'A\nB', qty: 2, note: null }], columns);
    expect(csv).toContain('"A\nB"');
  });

  it('bo‘sh ro‘yxatda faqat sarlavha qoladi', () => {
    const csv = buildCsv<Row>([], columns);
    expect(csv.replace('﻿', '')).toBe('Mahsulot;Miqdor;Izoh');
  });
});

describe('csvFileName', () => {
  it('sanani nomga qo‘shadi', () => {
    expect(csvFileName('mahsulotlar', new Date(2026, 9, 9))).toBe('mahsulotlar-09-10-2026.csv');
  });
});
