/**
 * Review findings (2026-12-18): malformed query parameters reached the database and ended as
 * HTTP 500 instead of a validation error (HTTP 400).
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { UserRole } from '../src/database/entities/index.js';
import { createAllRoleSessions, deleteRoleSessions, type RoleSession } from './helpers/roles.js';

const SUFFIX = `iv${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

describe('Malformed query parameters are rejected with 400 (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    dataSource = app.get(DataSource);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX);
  });

  afterAll(async () => {
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  const get = (url: string) =>
    request(app.getHttpServer()).get(url).set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`);

  it('GET /products/barcode/:code?warehouseId=abc -> 400', async () => {
    await get('/api/v1/products/barcode/123?warehouseId=abc').expect(400);
  });

  it('GET /orders?from=abc -> 400', async () => {
    await get('/api/v1/orders?from=abc').expect(400);
  });

  it('GET /orders?to=2026-13-45 -> 400', async () => {
    await get('/api/v1/orders?to=2026-13-45').expect(400);
  });

  it('GET /suppliers/:id/statement?from=abc -> 400', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .send({ name: `E2E ta'minotchi ${SUFFIX}` })
      .expect(201);
    const id = created.body.data.id as number;
    try {
      await get(`/api/v1/suppliers/${id}/statement?from=abc`).expect(400);
    } finally {
      await request(app.getHttpServer())
        .delete(`/api/v1/suppliers/${id}`)
        .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`);
    }
  });

  it('valid ISO dates are still accepted', async () => {
    await get('/api/v1/orders?from=2026-01-01&to=2026-12-31').expect(200);
    await get('/api/v1/orders?from=2026-01-01T10:00:00Z').expect(200);
  });
});
