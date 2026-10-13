import { NestFactory, Reflector } from '@nestjs/core';
import { ClassSerializerInterceptor, Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  const logger = new Logger('BINOKOR');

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

  const swaggerConfig = new DocumentBuilder()
    .setTitle('BINOKOR API')
    .setDescription(
      'Qurilish materiallarini sotish va ombor hisobini yuritish tizimi.\n\n' +
        'Avval `/auth/login` orqali token oling (demo: `admin@binokor.uz` / `Parol123!`), ' +
        "so'ng yuqoridagi **Authorize** tugmasi orqali kiriting.",
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: { persistAuthorization: true },
  });

  const port = config.get<number>('port') ?? 3000;
  await app.listen(port);

  logger.log(`Server ishga tushdi: http://localhost:${port}/api/v1`);
  logger.log(`Swagger hujjatlari:  http://localhost:${port}/api/docs`);
}

void bootstrap();
