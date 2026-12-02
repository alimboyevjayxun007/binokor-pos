/**
 * `GET /health/database` — reports the database the server is connected to, so
 * `04-database/testlar/integratsiya-test.py` can refuse to write into the wrong
 * one. Hidden in production. No DB or HTTP: the data source is faked.
 */
import { NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { HealthController } from './health.controller.js';

function makeController(nodeEnv: string, database = 'binokor_test') {
  const query = vi.fn().mockResolvedValue([{ database }]);
  const config = { get: () => nodeEnv } as unknown as ConfigService;
  const controller = new HealthController(config, { query } as unknown as DataSource);
  return { controller, query };
}

describe('HealthController', () => {
  it('returns the database of the live connection', async () => {
    const { controller, query } = makeController('development', 'binokor_test');
    await expect(controller.database()).resolves.toEqual({ database: 'binokor_test' });
    expect(query).toHaveBeenCalledWith('SELECT current_database() AS database');
  });

  it('does not exist in production and does not touch the database', async () => {
    const { controller, query } = makeController('production');
    await expect(controller.database()).rejects.toBeInstanceOf(NotFoundException);
    expect(query).not.toHaveBeenCalled();
  });
});
