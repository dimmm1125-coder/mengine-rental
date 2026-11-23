import 'reflect-metadata';
import path from 'node:path';
import dotenv from 'dotenv';
import fastifyCors from '@fastify/cors';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ logger: false, bodyLimit: 20 * 1024 * 1024, maxParamLength: 2048 }),
  );

  await app.register(fastifyCors, {
    origin: true,
    credentials: true,
  });

  const port = Number(process.env.API_PORT || 4000);
  await app.listen(port, '0.0.0.0');
  console.log(`[mengine-api] NestJS Fastify listening on http://127.0.0.1:${port}`);
}

bootstrap();
