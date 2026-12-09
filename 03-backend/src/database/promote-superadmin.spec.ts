/**
 * `promoteToSuperadmin` against the real test database: role change, detaching from stores,
 * unknown / malformed emails.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DataSource } from 'typeorm';
import { Store } from './entities/index.js';
import { promoteToSuperadmin } from './promote-superadmin.js';
import { createTestDataSource } from '../../test/helpers/test-datasource.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const EMAIL = `first-owner-${SUFFIX}@example.test`;

describe('promoteToSuperadmin', () => {
  let dataSource: DataSource;
  let userId: number;
  let storeId: number;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    const store = await dataSource
      .getRepository(Store)
      .findOneBy({ name: "Asosiy do'kon" });
    if (!store) throw new Error('"Asosiy do\'kon" topilmadi');
    storeId = store.id;

    const rows: Array<{ id: number }> = await dataSource.query(
      `INSERT INTO users (full_name, email, password_hash, role, is_active)
       VALUES ($1, $2, 'x', 'ADMIN', false) RETURNING id`,
      [`Owner ${SUFFIX}`, EMAIL],
    );
    userId = rows[0].id;
    await dataSource.query(
      'INSERT INTO user_stores (user_id, store_id) VALUES ($1, $2)',
      [userId, storeId],
    );
  });

  afterAll(async () => {
    await dataSource.query('DELETE FROM users WHERE id = $1', [userId]);
    await dataSource.destroy();
  });

  it('rejects a malformed email without touching the database', async () => {
    await expect(
      promoteToSuperadmin(dataSource, 'not-an-email'),
    ).rejects.toThrow("to'g'ri email emas");
  });

  it('rejects an unknown account', async () => {
    await expect(
      promoteToSuperadmin(dataSource, `nobody-${SUFFIX}@example.test`),
    ).rejects.toThrow('topilmadi');
  });

  it('makes the account an active SUPERADMIN and detaches it from every store', async () => {
    const result = await promoteToSuperadmin(
      dataSource,
      `  ${EMAIL.toUpperCase()} `,
    );
    expect(result).toEqual({ userId, detachedStores: 1 });

    const user: Array<{ role: string; is_active: boolean }> =
      await dataSource.query(
        'SELECT role, is_active FROM users WHERE id = $1',
        [userId],
      );
    expect(user[0]).toEqual({ role: 'SUPERADMIN', is_active: true });
    const links: Array<{ n: string }> = await dataSource.query(
      'SELECT count(*)::text AS n FROM user_stores WHERE user_id = $1',
      [userId],
    );
    expect(links[0].n).toBe('0');
  });

  it('is idempotent', async () => {
    expect(await promoteToSuperadmin(dataSource, EMAIL)).toEqual({
      userId,
      detachedStores: 0,
    });
  });
});
