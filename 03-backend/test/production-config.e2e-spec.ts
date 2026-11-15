/**
 * A-2 — "Backend production konfiguratsiyasi" smoke-testi (ACCEPTANCE.md).
 *
 * `NODE_ENV=production` holatida: (1) Swagger (`/api/docs`) sukut bo'yicha
 * O'CHIQ (404), (2) `helmet()` sarlavhalari barcha javoblarda bor.
 *
 * `main.ts`dagi bootstrap funksiyasi e2e testlarda chaqirilmaydi (har bir
 * `*.e2e-spec.ts` o'z Nest ilovasini `Test.createTestingModule` orqali
 * qo'lda quradi), shuning uchun shu faylda helmet/swagger sozlamalari
 * `main.ts` bilan AYNAN bir xil mantiqda qo'lda takrorlanadi — xuddi
 * `auth.e2e-spec.ts` global prefiks/validatsiyani takrorlagani kabi.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';

describe('Production konfiguratsiyasi (e2e)', () => {
  let app: INestApplication;
  let config: ConfigService;
  const originalNodeEnv = process.env.NODE_ENV;
  const originalJwtSecret = process.env.JWT_SECRET;
  const originalJwtRefreshSecret = process.env.JWT_REFRESH_SECRET;
  const originalSwaggerEnabled = process.env.SWAGGER_ENABLED;

  beforeAll(async () => {
    // Production rejimini simulyatsiya qilamiz — Joi (`config/validation.ts`)
    // shart qilgani uchun kuchli (32+), standart bo'lmagan sirlar bilan.
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'p'.repeat(40);
    process.env.JWT_REFRESH_SECRET = 'q'.repeat(40);
    delete process.env.SWAGGER_ENABLED;

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    config = app.get(ConfigService);

    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.use(helmet());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

    if (config.get<boolean>('swaggerEnabled')) {
      const swaggerConfig = new DocumentBuilder().setTitle('BINOKOR API').setVersion('1.0').build();
      const document = SwaggerModule.createDocument(app, swaggerConfig);
      SwaggerModule.setup('api/docs', app, document);
    }

    await app.init();
  }, 60_000);

  afterAll(async () => {
    await app.close();
    process.env.NODE_ENV = originalNodeEnv;
    process.env.JWT_SECRET = originalJwtSecret;
    process.env.JWT_REFRESH_SECRET = originalJwtRefreshSecret;
    if (originalSwaggerEnabled === undefined) delete process.env.SWAGGER_ENABLED;
    else process.env.SWAGGER_ENABLED = originalSwaggerEnabled;
  });

  it("config.swaggerEnabled production'da sukut bo'yicha false", () => {
    expect(config.get<boolean>('swaggerEnabled')).toBe(false);
  });

  it('GET /api/docs 404 qaytaradi (production da Swagger ro\'yxatdan o\'tmagan)', async () => {
    await request(app.getHttpServer()).get('/api/docs').expect(404);
  });

  it('helmet sarlavhalari barcha javoblarda bor', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/categories');
    expect(res.headers).toHaveProperty('x-content-type-options', 'nosniff');
    expect(res.headers).toHaveProperty('x-frame-options');
  });

  // Eslatma: "standart dev JWT_SECRET bilan production ishga tushmasligi"
  // ALLAQACHON `src/config/validation.spec.ts` da to'g'ridan-to'g'ri (toza,
  // holatsiz) Joi sxemasi orqali tekshirilgan. Shu faylda buni IKKINCHI marta
  // `AppModule`ni qayta kompilyatsiya qilib sinash ishonchsiz: `@nestjs/config`
  // bir xil process ichida dotenv/validatsiyani bir marta keshlaydi, shuning
  // uchun bu yerda qayta qurish kafolatlangan ravishda qayta rad etmaydi.
});
