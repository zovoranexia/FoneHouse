import './config/load-env';
import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { mkdirSync } from 'node:fs';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { AppConfig } from './config/app-config';
import { StorageService } from './uploads/storage.service';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true }); // rawBody: webhook signatures are computed over the exact bytes
  const config = app.get(AppConfig);
  const storage = app.get(StorageService);
  const logger = new Logger('Bootstrap');

  // Behind nginx the client IP comes from X-Forwarded-For (used by rate limiting and audit logs).
  app.set('trust proxy', config.trustProxy ? 1 : false);
  app.disable('x-powered-by');

  app.use(
    helmet({
      // Product images are loaded cross-origin by the storefront.
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      // Swagger UI needs inline scripts; a JSON API gains little from CSP anyway.
      contentSecurityPolicy: config.enableSwagger ? false : undefined,
    }),
  );
  app.use(cookieParser());

  app.enableCors({
    origin: (origin, callback) => callback(null, !origin || config.corsOrigins.includes(origin.replace(/\/$/, ''))),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Locale', 'X-Cart-Token'],
    exposedHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'Retry-After'],
    maxAge: 600,
  });

  app.setGlobalPrefix('api');
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // strip unknown properties…
      forbidNonWhitelisted: true, // …and reject the request instead of silently ignoring them
      transform: true,
    }),
  );

  // Public uploads (product images, banners). In production nginx serves this folder directly.
  mkdirSync(storage.publicRoot, { recursive: true });
  app.useStaticAssets(storage.publicRoot, {
    prefix: config.upload.publicUrl,
    index: false,
    dotfiles: 'deny',
    maxAge: '7d',
    immutable: true, // files are never rewritten: each upload gets a new random name
    setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
  });

  if (config.enableSwagger) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('FoneHaus API')
        .setDescription('REST API for shop.fonehaus.tl — storefront, backoffice and payments.')
        .setVersion('0.2.0')
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup('api/docs', app, document, { swaggerOptions: { persistAuthorization: true } });
    logger.log(`Swagger UI: http://localhost:${config.port}/api/docs`);
  }

  app.enableShutdownHooks();
  await app.listen(config.port, '0.0.0.0');
  logger.log(`API listening on http://localhost:${config.port}/api (${config.nodeEnv})`);
}

bootstrap().catch((error) => {
  // eslint-disable-next-line no-console
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
