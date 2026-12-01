/**
 * Decides whether the destructive demo seed may run. The seed truncates every
 * table and creates accounts with a publicly known demo password.
 *
 * Returns the message explaining the refusal, or `null` when the run is allowed.
 */
export function seedRefusalReason(env: NodeJS.ProcessEnv, argv: readonly string[]): string | null {
  const database = env.DB_NAME ?? 'binokor_db';

  if (env.NODE_ENV === 'production') {
    return `RAD ETILDI: NODE_ENV=production — demo seed "${database}" bazasida ishga tushirilmaydi.`;
  }

  if (!argv.includes('--force')) {
    return [
      '',
      `OGOHLANTIRISH: bu skript "${database}" bazasidagi BARCHA jadvallarni`,
      'TRUNCATE ... RESTART IDENTITY CASCADE bilan butunlay tozalaydi, so\'ngra',
      "demo ma'lumotlarni qaytadan yozadi. Bu QAYTARIB BO'LMAYDIGAN amal.",
      '',
      "Davom etish uchun --force bayrog'i bilan ishga tushiring:",
      '  node --env-file=.env dist/database/seed.js --force',
      '',
    ].join('\n');
  }

  return null;
}

/**
 * Credentials for the seed connection. `DB_APP_USER` is the RLS-restricted
 * runtime role and does not own the sequences, so the seed must use `DB_USER`.
 */
export function seedCredentials(env: NodeJS.ProcessEnv): { username: string; password: string } {
  return { username: env.DB_USER ?? 'postgres', password: env.DB_PASSWORD ?? '' };
}

/**
 * Second confirmation for a database that already holds data: `--force` alone is
 * what the install steps use, so wiping existing rows also requires naming the
 * target with `--wipe=<database>`.
 */
export function existingDataRefusalReason(rowCount: number, database: string, argv: readonly string[]): string | null {
  if (rowCount === 0 || argv.includes(`--wipe=${database}`)) return null;

  return [
    `RAD ETILDI: "${database}" bazasida ${rowCount} ta yozuv bor (foydalanuvchi, mahsulot, sotuv).`,
    "Ularni o'chirishga ishonchingiz komil bo'lsa, baza nomini aniq ko'rsating:",
    `  node --env-file=.env dist/database/seed.js --force --wipe=${database}`,
  ].join('\n');
}
