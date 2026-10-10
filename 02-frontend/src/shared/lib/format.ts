/**
 * Formatlash yordamchilari.
 *
 * Brief 5-bo'lim, 8-band: narxlar so'mda, mingliklar BO'SH JOY bilan ajratiladi
 * (`1 250 000 so'm`), sana `DD.MM.YYYY`, vaqt `HH:MM`.
 *
 * `Intl` ning `uz-UZ` lokali ba'zi muhitlarda mavjud bo'lmasligi mumkin, shu
 * sababli ajratgich qo'lda, uzilmas bo'sh joy (U+00A0) bilan qo'yiladi — aks
 * holda raqam qator oxirida bo'linib ketadi.
 */

const NBSP = ' ';

/** `1250000` → `1 250 000` */
export function formatNumber(value: number, fractionDigits = 0): string {
  if (!Number.isFinite(value)) return '—';
  const fixed = Math.abs(value).toFixed(fractionDigits);
  const [intPart = '0', fracPart] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  const sign = value < 0 ? '−' : '';
  return fracPart ? `${sign}${grouped},${fracPart}` : `${sign}${grouped}`;
}

/** `1250000` → `1 250 000 so'm` */
export function formatMoney(value: number): string {
  return `${formatNumber(value)}${NBSP}so'm`;
}

/**
 * Yirik summalarni qisqartirish — grafik o'qlari va tor kartalar uchun.
 * `48320000` → `48,3 mln`
 */
export function formatMoneyShort(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${formatNumber(value / 1_000_000_000, 1)}${NBSP}mlrd`;
  if (abs >= 1_000_000) return `${formatNumber(value / 1_000_000, 1)}${NBSP}mln`;
  if (abs >= 1_000) return `${formatNumber(value / 1_000, 0)}${NBSP}ming`;
  return formatNumber(value);
}

/**
 * Miqdor + o'lchov birligi. Kasr qismi faqat kerak bo'lganda ko'rsatiladi:
 * `40 qop`, lekin `1,5 m³`.
 */
export function formatQuantity(value: number, unit?: string | null): string {
  const hasFraction = Math.abs(value % 1) > 1e-9;
  // Ortiqcha nollar faqat KASR qismidan olinadi. Butun songa tegmaydi —
  // aks holda `240` → `24` bo'lib qolardi.
  const text = hasFraction
    ? formatNumber(value, 3).replace(/(,\d*?)0+$/, '$1').replace(/,$/, '')
    : formatNumber(value, 0);
  return unit ? `${text}${NBSP}${unit}` : text;
}

function toDate(value: string | Date): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** `2026-10-09T14:35:00Z` → `09.10.2026` */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = toDate(value);
  if (!date) return '—';
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
}

/** `2026-10-09T14:35:00Z` → `14:35` */
export function formatTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = toDate(value);
  if (!date) return '—';
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** `09.10.2026 14:35` */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = toDate(value);
  if (!date) return '—';
  return `${formatDate(date)} ${formatTime(date)}`;
}

/** `<input type="date">` uchun `YYYY-MM-DD` */
export function toInputDate(value: string | Date): string {
  const date = toDate(value);
  if (!date) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const MONTHS_UZ = [
  'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun',
  'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr',
];

/** `2026-10` yoki ISO sana → `Oktabr` */
export function formatMonth(value: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(value);
  const index = match?.[2] ? Number(match[2]) - 1 : toDate(value)?.getMonth();
  return index === undefined ? value : (MONTHS_UZ[index] ?? value);
}

/** `25 daqiqa oldin`, `2 soat oldin`, `kecha`, `3 kun oldin` */
export function formatRelative(value: string | Date, now: Date = new Date()): string {
  const date = toDate(value);
  if (!date) return '—';
  const diffMin = Math.round((now.getTime() - date.getTime()) / 60_000);

  if (diffMin < 1) return 'hozirgina';
  if (diffMin < 60) return `${diffMin} daqiqa oldin`;

  const diffHour = Math.round(diffMin / 60);
  if (diffHour < 24) return `${diffHour} soat oldin`;

  const diffDay = Math.round(diffHour / 24);
  if (diffDay === 1) return 'kecha';
  if (diffDay < 30) return `${diffDay} kun oldin`;

  return formatDate(date);
}

/** `Alimboyev Jayxun` → `AJ` */
export function initials(fullName: string): string {
  const cleaned = fullName.replace(/["«»]/g, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const second = parts[1]?.[0] ?? '';
  return (first + second).toUpperCase() || '—';
}

/** `+998901234567` → `+998 90 123 45 67` */
export function formatPhone(value: string | null | undefined): string {
  if (!value) return '—';
  const digits = value.replace(/\D/g, '');
  const match = /^998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(digits);
  return match ? `+998 ${match[1]} ${match[2]} ${match[3]} ${match[4]}` : value;
}
