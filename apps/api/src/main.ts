import 'reflect-metadata';
import * as dotenv from 'dotenv';
import * as path from 'node:path';
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import express from 'express';
import * as fs from 'node:fs';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  app.setGlobalPrefix('api/v1');
  app.use(
    helmet({
      contentSecurityPolicy: false,
    }),
  );
  app.use(cookieParser());

  const port = Number(process.env.PORT || 3333);
  const configuredOrigins = (process.env.WEB_URL || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const allowedOrigins = new Set([
    ...configuredOrigins,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
  ]);

  app.enableCors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (
        allowedOrigins.has(origin) ||
        origin.startsWith('chrome-extension://')
      ) {
        return callback(null, true);
      }
      // Em ambiente de desenvolvimento/homologação local, libera acessos na rede local/loopback
      if (
        process.env.NODE_ENV !== 'production' &&
        /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|100\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(
          origin,
        )
      ) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Gestão de Comunicação — API')
    .setDescription(
      'API REST corporativa com trilha de auditoria append-only e encadeamento criptográfico SHA-256 (Hash Chain).',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  // Serve também o Painel Web compilado na raiz (:3333) caso exista
  const webDistCandidates = [
    path.resolve(process.cwd(), '../web/dist'),
    path.resolve(process.cwd(), 'apps/web/dist'),
  ];
  const webDist = webDistCandidates.find((p) => fs.existsSync(path.join(p, 'index.html')));
  if (webDist) {
    const httpAdapter = app.getHttpAdapter().getInstance();
    httpAdapter.use(express.static(webDist));
    httpAdapter.get(/^\/(?!api(\/|$)).*/, (_req: any, res: any) => {
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  await app.listen(port);
  console.log(`Painel Web + API ativos em http://localhost:${port}`);
  console.log(`Documentação OpenAPI em http://localhost:${port}/api/docs`);
}

bootstrap();
