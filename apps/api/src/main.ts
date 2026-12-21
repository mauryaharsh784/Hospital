import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import {Workspaces} from './database/workspaces';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<import('@nestjs/platform-express').NestExpressApplication>(AppModule, { rawBody: true });

  const prefix = process.env.API_PREFIX || 'api/v1';
  app.setGlobalPrefix(prefix);

  app.useBodyParser('json',{limit:'1500kb'});
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  const spaces=app.get(Workspaces);
  app.use(spaces.http.bind(spaces));
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  );

  // OpenAPI / Swagger Documentation
  const config = new DocumentBuilder()
    .setTitle('Niramaya Care Hospital OS API')
    .setDescription('Multi-hospital modular monolith API powering clinical, OPD, IPD, pharmacy, lab, billing, HR & real-time operations.')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup(`${prefix}/docs`, app, document);

  const port = Number(process.env.API_PORT) || 4000;
  await app.listen(port, process.env.API_HOST || '0.0.0.0');
  logger.log(`🏥 Niramaya Care API listening on http://localhost:${port}/${prefix}`);
  logger.log(`📘 OpenAPI docs available at http://localhost:${port}/${prefix}/docs`);
}

bootstrap();
