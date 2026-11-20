/**
 * MT-08 (ACCEPTANCE-2.md) — kodda `stores.id = 1` kabi qattiq raqamga
 * bog'lanish YO'QLIGINI tasdiqlovchi STATIK (fayl matnini o'qiydigan)
 * test. "Asosiy do'kon"ning ID'si `SERIAL`/`IDENTITY`dan kelgani uchun 1
 * bo'lishi KAFOLATLANMAYDI — har doim nom orqali (`WHERE name = 'Asosiy
 * do''kon'`) qidirilishi SHART.
 *
 * Tekshiriladigan naqshlar (katta-kichik harfga sezgir EMAS):
 *   `store_id = 1`, `store_id=1`, `storeId === 1`, `storeId = 1`,
 *   `WHERE store_id = 1`
 * `node_modules`/`dist` chetlanadi. Test fayllarining o'zi (masalan shu
 * fayl yoki fixture'lardagi "ID 1 emasligini tasdiqlash" misollari)
 * ATAYLAB tashqarida qoladi — faqat ISHLAB CHIQARISH kodi (`src/`,
 * standalone skriptlar) va SQL migratsiyalar tekshiriladi.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const BACKEND_SRC = join(HERE, '..');
const REPO_ROOT = join(HERE, '..', '..', '..');
const DATABASE_SQL = join(REPO_ROOT, '04-database', 'sql');

const HARDCODED_PATTERNS: RegExp[] = [
  /store_id\s*[=:]\s*1\b(?!\d)/i,
  /storeId\s*===?\s*1\b(?!\d)/i,
  /WHERE\s+store_id\s*=\s*1\b(?!\d)/i,
];

function listFiles(dir: string, exts: string[], acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry.endsWith('.spec.ts') || entry.endsWith('.e2e-spec.ts')) continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) listFiles(full, exts, acc);
    else if (exts.some((ext) => entry.endsWith(ext))) acc.push(full);
  }
  return acc;
}

describe("MT-08 — stores.id=1ga qattiq bog'lanish yo'q", () => {
  it("03-backend/src ichida 'store_id = 1' / 'storeId === 1' kabi qattiq qiymat yo'q", () => {
    const files = listFiles(BACKEND_SRC, ['.ts']);
    const offenders: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      for (const pattern of HARDCODED_PATTERNS) {
        if (pattern.test(content)) offenders.push(`${file} (${pattern})`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("04-database/sql migratsiyalarida 'WHERE store_id = 1' yo'q (nom orqali qidiriladi)", () => {
    const files = listFiles(DATABASE_SQL, ['.sql']);
    const offenders: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      if (/WHERE\s+store_id\s*=\s*1\b(?!\d)/i.test(content)) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });
});
