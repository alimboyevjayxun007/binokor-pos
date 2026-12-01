import { describe, expect, it } from 'vitest';
import { existingDataRefusalReason, seedCredentials, seedRefusalReason } from './seed-guard.js';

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

describe('existingDataRefusalReason', () => {
  it('allows an empty database with just --force', () => {
    expect(existingDataRefusalReason(0, 'shop_db', ['--force'])).toBeNull();
  });

  it('refuses to wipe a database with rows and tells which flag is required', () => {
    expect(existingDataRefusalReason(12, 'shop_db', ['--force'])).toContain('--wipe=shop_db');
  });

  it('refuses when the flag names another database', () => {
    expect(existingDataRefusalReason(12, 'shop_db', ['--force', '--wipe=shop_test'])).not.toBeNull();
  });

  it('allows wiping when the flag names the target database', () => {
    expect(existingDataRefusalReason(12, 'shop_db', ['--force', '--wipe=shop_db'])).toBeNull();
  });
});
