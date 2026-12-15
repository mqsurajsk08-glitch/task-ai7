import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import * as express from 'express';
import helmet from 'helmet';
import serverless = require('serverless-http');
import { AppModule } from './app.module';

let cachedHandler: any = null;

export async function getNestServerlessHandler() {
  if (cachedHandler) return cachedHandler;

  if (process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('connection_limit=')) {
    const sep = process.env.DATABASE_URL.includes('?') ? '&' : '?';
    process.env.DATABASE_URL = `${process.env.DATABASE_URL}${sep}connection_limit=3&pool_timeout=15`;
  }

  const expressApp = express();
  const app = await NestFactory.create(AppModule, new ExpressAdapter(expressApp), {
    logger: ['error', 'warn'],
  });

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.enableCors({ origin: '*', credentials: true });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  );

  await app.init();
  cachedHandler = serverless(expressApp, {
    binary: ['image/*', 'application/pdf', 'application/octet-stream'],
  });
  return cachedHandler;
}
