import { config as loadEnv } from 'dotenv';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ensurePgRlsPatchApplied } from './pg-rls.patch.js';
import { getTenantContext, runWithTenantContext, type TenantContext } from './tenant-context.js';

loadEnv();

interface Seen {
  session: string;
  bypass: string;
  inCallback: number | null | undefined;
}

describe('pg RLS patch under a saturated pool', () => {
  let pool: Pool;

  beforeAll(() => {
    ensurePgRlsPatchApplied();
    // One connection, so every concurrent checkout after the first is queued and
    // served from inside another caller's `release()`.
    pool = new Pool({
      host: process.env.DB_HOST ?? '127.0.0.1',
      port: Number(process.env.DB_PORT ?? 5432),
      user: process.env.DB_USER ?? 'postgres',
      password: process.env.DB_PASSWORD ?? '',
      database: 'binokor_test',
      max: 1,
    });
  });

  afterAll(async () => {
    await pool.end();
  });

  const QUERY =
    "SELECT current_setting('app.current_store_id') AS session, current_setting('app.bypass_rls') AS bypass, pg_sleep(0.02)";

  /** Callback-style checkout, the shape TypeORM uses. */
  function readWithCallback(context: TenantContext): Promise<Seen> {
    return runWithTenantContext(context, () => new Promise<Seen>((resolve, reject) => {
      pool.connect((error, client, release) => {
        if (error || !client) {
          reject(error);
          return;
        }
        const inCallback = getTenantContext()?.storeId;
        client.query(QUERY).then(
          (result) => {
            release();
            resolve({ session: result.rows[0].session, bypass: result.rows[0].bypass, inCallback });
          },
          (queryError: Error) => {
            release(queryError);
            reject(queryError);
          },
        );
      });
    }));
  }

  /** Promise-style checkout. */
  function readWithPromise(context: TenantContext): Promise<string> {
    return runWithTenantContext(context, async () => {
      const client = await pool.connect();
      try {
        return (await client.query(QUERY)).rows[0].session as string;
      } finally {
        client.release();
      }
    });
  }

  it('gives each queued checkout its own store, not the releasing caller\'s', async () => {
    const seen = await Promise.all([1, 2, 3].map((storeId) => readWithCallback({ storeId, bypass: false })));

    expect(seen.map((s) => s.session)).toEqual(['1', '2', '3']);
    expect(seen.map((s) => s.inCallback)).toEqual([1, 2, 3]);
  });

  it('does not leak an RLS bypass to the next queued caller', async () => {
    const [, tenant] = await Promise.all([
      readWithCallback({ storeId: null, bypass: true }),
      readWithCallback({ storeId: 7, bypass: false }),
    ]);

    expect(tenant).toMatchObject({ session: '7', bypass: 'off' });
  });

  it('keeps the context for promise-style checkouts', async () => {
    const seen = await Promise.all([4, 5].map((storeId) => readWithPromise({ storeId, bypass: false })));

    expect(seen).toEqual(['4', '5']);
  });
});
