import { NestFactory, Reflector } from '@nestjs/core';
import { ClassSerializerInterceptor, Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { looksLikeProductionHost } from './config/prod-check.js';
import { paymeConfigErrors, paymeConfigWarnings } from './config/configuration.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  const logger = new Logger('BINOKOR');

  // Soha mutaxassisi auditi (A++ 4-band) — `NODE_ENV=production` BARCHA
  // production himoyalarini (DB_SYNCHRONIZE taqiqi, kuchli JWT, Swagger
  // yopilishi, SEC-01 auto-activate taqiqi) yoqadigan YAGONA kalit. Shuni
  // o'zgartirishni unutish tizimni "xavfsiz ko'rinib, himoyasiz" qilib
  // qo'yadi — shuning uchun sozlamalar real serverga o'xshab qolganda
  // ko'zga tashlanadigan ogohlantirish chiqaramiz (ishga tushishni
  // TO'XTATMAYDI, faqat e'tiborsiz qolmasligi uchun).
  const nodeEnv = config.get<string>('nodeEnv') ?? 'development';
  if (
    looksLikeProductionHost({
      nodeEnv,
      corsOrigin: config.get<string>('corsOrigin') ?? '',
      dbHost: config.get<string>('database.host') ?? '',
      port: config.get<number>('port') ?? 3000,
    })
  ) {
    logger.warn('='.repeat(78));
    logger.warn(
      `DIQQAT: NODE_ENV=${nodeEnv} (production EMAS), shuning uchun production ` +
        "himoyalari O'CHIQ — DB_SYNCHRONIZE cheklovi, kuchli JWT talabi, Swagger " +
        "yopilishi va SEC-01 auto-activate taqig'i ISHLAMAYDI. Sozlamalaringiz " +
        "(CORS_ORIGIN/DB_HOST/PORT) haqiqiy serverga o'xshaydi — NODE_ENV=production " +
        "qilishni unutmadingizmi? Tekshirish: npm run prod:check",
    );
    logger.warn('='.repeat(78));
  }

  // ADR-16 / L3 — production with Payme keys but no explicit PAYME_MODE: refuse to start.
  const paymeErrors = paymeConfigErrors({ ...process.env, NODE_ENV: nodeEnv });
  if (paymeErrors.length > 0) throw new Error(paymeErrors.join(' '));

  // ADR-16 — Payme sinov rejimi productionda qolib ketmasin (kalit qiymati chiqarilmaydi).
  for (const warning of paymeConfigWarnings({ ...process.env, NODE_ENV: nodeEnv })) logger.warn(warning);

  // Reverse-proxy (nginx va h.k.) orqasida ishga tushganda haqiqiy mijoz IP
  // manzilini `X-Forwarded-For` dan olish uchun — SYS-01 rate-limit va
  // SYS-02 audit jurnali aynan shu IP ni yozadi.
  if (config.get<boolean>('trustProxy')) {
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
  }

  // HTTP xavfsizlik sarlavhalari (HSTS, X-Content-Type-Options va h.k.) —
  // SYS-01/SYS-02 bilan birga "qo'shimcha xavfsizlik" talabi (BOSQICH 4).
  app.use(helmet());

  // Barcha endpointlar /api/v1 ostida (brief 6-bo'lim)
  app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });

  app.enableCors({
    origin: config.get<string>('corsOrigin'),
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // DTO da e'lon qilinmagan maydonlar tashlab yuboriladi
      forbidNonWhitelisted: true, // ortiqcha maydon kelsa — 400
      transform: true, // query parametrlarini DTO tiplariga aylantiradi
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  // `@Exclude()` bilan belgilangan maydonlar (masalan password_hash)
  // javobga tushmasligi uchun
  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

  // Production da Swagger sukut bo'yicha O'CHIQ (demo kirish ma'lumotlari
  // tashqariga chiqib qolmasligi uchun) — `SWAGGER_ENABLED=true` bilan
  // ataylab yoqish mumkin (masalan, ichki staging muhitida).
  if (config.get<boolean>('swaggerEnabled')) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('BINOKOR API')
      .setDescription(
        'Qurilish materiallarini sotish va ombor hisobini yuritish tizimi.\n\n' +
          "Avval `/auth/login` orqali token oling, so'ng yuqoridagi **Authorize** tugmasi orqali kiriting.",
      )
      .setVersion('1.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  // SIGTERM/SIGINT kelganda TypeORM ulanishi va boshqa `onModuleDestroy`
  // qayliqlari tartibli yopilishi uchun (production deploy/restart paytida
  // ulanishlar "osilib qolmasligi" uchun).
  app.enableShutdownHooks();

  const port = config.get<number>('port') ?? 3000;
  await app.listen(port);

  logger.log(`Server ishga tushdi: http://localhost:${port}/api/v1`);
  if (config.get<boolean>('swaggerEnabled')) {
    logger.log(`Swagger hujjatlari:  http://localhost:${port}/api/docs`);
  }
}

void bootstrap();
