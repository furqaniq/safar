import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { SeedService } from './seed.service';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({ origin: true, credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  const docs = new DocumentBuilder().setTitle('Safar API').setVersion('0.1').addBearerAuth().build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, docs));
  if (process.env.SEED_ON_BOOT !== 'false') await app.get(SeedService).seedIfEmpty();
  await app.listen(Number(process.env.PORT ?? 4000), '0.0.0.0');
}
bootstrap();
