/**
 * Jadvallarni CSV ga eksport qilish.
 *
 * Backend hali eksport endpointiga ega emas, lekin "Eksport" tugmasi
 * ishlamasdan turishi kerak emas — shuning uchun fayl brauzerning o'zida
 * yig'iladi. 4-bosqichda server tomonidagi Excel eksporti qo'shilsa, shu
 * funksiya o'rnini bosadi.
 */

/** Excel CSV ni `;` bilan ochadi (o'nlik ajratgich vergul bo'lgan lokalda). */
const DELIMITER = ';';

/** Excel UTF-8 ni faqat BOM bilan to'g'ri taniydi — aks holda `o'` buziladi. */
const BOM = '﻿';

export interface CsvColumn<T> {
  header: string;
  /** Katak qiymati. Raqamlar formatlanmagan holda berilsin — Excel o'zi hisoblaydi. */
  value: (row: T) => string | number | null | undefined;
}

function escapeCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  // Ajratgich, tirnoq yoki qator uzilishi bo'lsa — tirnoqqa olamiz
  if (text.includes(DELIMITER) || text.includes('"') || /[\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** Qatorlardan CSV matnini yig'adi. */
export function buildCsv<T>(rows: T[], columns: CsvColumn<T>[]): string {
  const head = columns.map((c) => escapeCell(c.header)).join(DELIMITER);
  const body = rows.map((row) => columns.map((c) => escapeCell(c.value(row))).join(DELIMITER));
  return BOM + [head, ...body].join('\r\n');
}

/** Faylni foydalanuvchiga yuklab beradi. */
export function downloadCsv<T>(fileName: string, rows: T[], columns: CsvColumn<T>[]): void {
  const blob = new Blob([buildCsv(rows, columns)], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.endsWith('.csv') ? fileName : `${fileName}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** `mahsulotlar-09-10-2026.csv` ko'rinishidagi nom yasaydi. */
export function csvFileName(base: string, date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${base}-${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()}.csv`;
}
