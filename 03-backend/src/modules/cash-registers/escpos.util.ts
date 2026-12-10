/**
 * ADR-13 — minimal ESC/POS byte builder for receipt printers.
 *
 * Text is ASCII only for now: Uzbek Latin apostrophes are mapped to `'` and
 * every other non-ASCII character becomes `?`. Code page selection (Cyrillic,
 * CP866 and the like) comes with the desktop app, which knows the exact
 * printer model.
 */

export const ESC = 0x1b;
export const GS = 0x1d;
export const LF = 0x0a;

/** `ESC @` — reset the printer to its power-on state. */
export const INIT = [ESC, 0x40] as const;
/** `GS V 66 0` — feed to the cutter and make a partial cut. */
export const PARTIAL_CUT = [GS, 0x56, 66, 0] as const;

export type Alignment = 'left' | 'center' | 'right';

const ALIGN_CODE: Record<Alignment, number> = { left: 0, center: 1, right: 2 };

/** Characters per line of the default font A for each paper width (mm). */
export const LINE_WIDTH: Record<58 | 80, number> = { 58: 32, 80: 48 };

const APOSTROPHES = /[‘’ʻʼ`´]/g;

/** Encodes text as printable ASCII bytes (see the module comment). */
export function encodeText(text: string): number[] {
  const bytes: number[] = [];
  for (const char of text.replace(APOSTROPHES, "'")) {
    const code = char.codePointAt(0) ?? 0x3f;
    bytes.push(code >= 0x20 && code <= 0x7e ? code : 0x3f);
  }
  return bytes;
}

export class EscPosBuilder {
  private readonly bytes: number[] = [];

  init(): this {
    this.bytes.push(...INIT);
    return this;
  }

  /** `ESC a n` */
  align(alignment: Alignment): this {
    this.bytes.push(ESC, 0x61, ALIGN_CODE[alignment]);
    return this;
  }

  line(text = ''): this {
    this.bytes.push(...encodeText(text), LF);
    return this;
  }

  /** `ESC d n` — print and feed `n` lines. */
  feed(lines: number): this {
    this.bytes.push(ESC, 0x64, Math.max(0, Math.min(255, Math.trunc(lines))));
    return this;
  }

  cut(): this {
    this.bytes.push(...PARTIAL_CUT);
    return this;
  }

  build(): Buffer {
    return Buffer.from(this.bytes);
  }
}

export interface TestReceiptInput {
  registerName: string;
  warehouseName: string;
  paperWidth: 58 | 80;
  printedAt: Date;
}

/** `2026-12-10 14:05` in Tashkent time (the shops' time zone). */
export function formatReceiptDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')} ${part('hour')}:${part('minute')}`;
}

/** The fixed test receipt sent by `POST /cash-registers/:id/test-print`. */
export function buildTestReceipt(input: TestReceiptInput): Buffer {
  const separator = '-'.repeat(LINE_WIDTH[input.paperWidth]);
  return new EscPosBuilder()
    .init()
    .align('center')
    .line('BINOKOR POS')
    .line('Sinov cheki')
    .line(separator)
    .line(`Kassa: ${input.registerName}`)
    .line(`Ombor: ${input.warehouseName}`)
    .line(formatReceiptDate(input.printedAt))
    .line(separator)
    .align('left')
    .feed(4)
    .cut()
    .build();
}
