/**
 * Promotes an already registered account to SUPERADMIN.
 *
 * `seed` never creates a SUPERADMIN and the panel lets only an existing one create more,
 * so the very first one has to be promoted out of band. The account is registered through
 * `/register` first; this script then, in ONE transaction:
 *   1. sets role = SUPERADMIN and is_active = true;
 *   2. detaches the account from every store (an account still attached to a store could be
 *      changed by that store's ADMIN, see ADR-11).
 *
 * Usage (after `npm run build`):
 *   npm run superadmin:promote -- owner@example.com
 */
import 'reflect-metadata';
import { fileURLToPath } from 'node:url';
import { DataSource } from 'typeorm';
import { ALL_ENTITIES } from './entities/index.js';
import { withSuperadminContext } from './with-superadmin-context.js';

export interface PromoteResult {
  userId: number;
  detachedStores: number;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function promoteToSuperadmin(
  dataSource: DataSource,
  email: string,
): Promise<PromoteResult> {
  const normalized = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalized)) {
    throw new Error(`"${email}" to'g'ri email emas`);
  }

  // user_stores is under RLS: the explicit bypass is needed to see and delete rows of any store.
  return withSuperadminContext(dataSource, (manager) =>
    manager.transaction(async (tx) => {
      const rows: Array<{ id: number }> = await tx.query(
        'SELECT id FROM users WHERE lower(email) = $1',
        [normalized],
      );
      if (rows.length === 0) {
        throw new Error(
          `"${normalized}" topilmadi — avval /register orqali hisob oching`,
        );
      }
      const userId = rows[0].id;

      await tx.query(
        "UPDATE users SET role = 'SUPERADMIN', is_active = true WHERE id = $1",
        [userId],
      );
      // DELETE ... RETURNING yields [rows, count] in the pg driver through TypeORM.
      const deleted: unknown = await tx.query(
        'DELETE FROM user_stores WHERE user_id = $1 RETURNING store_id',
        [userId],
      );
      const detachedStores =
        Array.isArray(deleted) && Array.isArray(deleted[0])
          ? deleted[0].length
          : Array.isArray(deleted)
            ? deleted.length
            : 0;
      return { userId, detachedStores };
    }),
  );
}

async function main(): Promise<void> {
  const email = process.argv[2];
  if (!email) {
    console.error(
      '✗ Email kerak: npm run superadmin:promote -- owner@example.com',
    );
    process.exitCode = 1;
    return;
  }

  const dataSource = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 5432),
    username: process.env.DB_APP_USER ?? process.env.DB_USER ?? 'postgres',
    password: process.env.DB_APP_PASSWORD ?? process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME ?? 'binokor_db',
    entities: ALL_ENTITIES,
    synchronize: false,
    logging: false,
  });

  console.log(
    `Ulanish: ${process.env.DB_HOST ?? '127.0.0.1'}:${process.env.DB_PORT ?? 5432}/${process.env.DB_NAME ?? 'binokor_db'}`,
  );
  await dataSource.initialize();
  try {
    const { userId, detachedStores } = await promoteToSuperadmin(
      dataSource,
      email,
    );
    console.log(
      `✓ Foydalanuvchi #${userId} SUPERADMIN qilindi, ${detachedStores} ta do'kondan ajratildi. Qayta kiring.`,
    );
  } finally {
    await dataSource.destroy();
  }
}

const isMainModule =
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === process.argv[1];
if (isMainModule) {
  main().catch((err) => {
    console.error(
      "\n✗ superadmin:promote xatolik bilan to'xtadi:",
      err instanceof Error ? err.message : err,
    );
    process.exitCode = 1;
  });
}
