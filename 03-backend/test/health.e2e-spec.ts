/**
 * `GET /health/database` over HTTP: public (the integration script calls it
 * before logging in) and answers 404 in production.
 */
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './helpers/app.js';

describe('GET /health/database (e2e)', () => {
  describe('outside production', () => {
    let app: INestApplication;

    beforeAll(async () => {
      app = await createTestApp();
    }, 60_000);

    afterAll(async () => {
      await app.close();
    });

    it('answers without a token with the connected database', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health/database').expect(200);
      expect(res.body.data).toEqual({ database: process.env.DB_NAME });
    });
  });

  describe('in production', () => {
    let app: INestApplication;
    const saved = {
      NODE_ENV: process.env.NODE_ENV,
      JWT_SECRET: process.env.JWT_SECRET,
      JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET,
    };

    beforeAll(async () => {
      // Same setup as production-config.e2e-spec.ts: Joi demands strong secrets.
      process.env.NODE_ENV = 'production';
      process.env.JWT_SECRET = 'p'.repeat(40);
      process.env.JWT_REFRESH_SECRET = 'q'.repeat(40);
      app = await createTestApp();
    }, 60_000);

    afterAll(async () => {
      await app.close();
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });

    it('answers 404', async () => {
      await request(app.getHttpServer()).get('/api/v1/health/database').expect(404);
    });
  });
});
