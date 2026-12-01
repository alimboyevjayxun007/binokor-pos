import { describe, expect, it } from 'vitest';
import { seedCredentials, seedRefusalReason } from './seed-guard.js';

describe('seedRefusalReason', () => {
  it('refuses in production even with --force', () => {
    expect(seedRefusalReason({ NODE_ENV: 'production' }, ['node', 'seed.js', '--force'])).toContain('production');
  });

  it('refuses without --force', () => {
    expect(seedRefusalReason({ NODE_ENV: 'development' }, ['node', 'seed.js'])).toContain('--force');
  });

  it('names the database that would be wiped', () => {
    expect(seedRefusalReason({ DB_NAME: 'shop_db' }, ['node', 'seed.js'])).toContain('shop_db');
  });

  it('allows a forced run outside production', () => {
    expect(seedRefusalReason({ NODE_ENV: 'test' }, ['node', 'seed.js', '--force'])).toBeNull();
  });
});

describe('seedCredentials', () => {
  it('connects as the owner role because TRUNCATE ... RESTART IDENTITY needs sequence ownership', () => {
    const env = { DB_USER: 'owner', DB_PASSWORD: 'o', DB_APP_USER: 'restricted', DB_APP_PASSWORD: 'r' };
    expect(seedCredentials(env)).toEqual({ username: 'owner', password: 'o' });
  });

  it('falls back to the local defaults', () => {
    expect(seedCredentials({})).toEqual({ username: 'postgres', password: '' });
  });
});
