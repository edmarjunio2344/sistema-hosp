import 'reflect-metadata';
import * as dotenv from 'dotenv';
import * as path from 'node:path';
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { SeedService } from './seed.service';

async function runSeed() {
  const app = await NestFactory.createApplicationContext(AppModule);
  try {
    const seeder = app.get(SeedService);
    const seeded = await seeder.seedIfEmpty();
    console.log(
      seeded
        ? 'Massa inicial inserida com sucesso.'
        : 'O banco já possui dados; seed ignorado.',
    );
  } finally {
    await app.close();
  }
}

runSeed().catch((err) => {
  console.error('Erro ao executar seed:', err);
  process.exit(1);
});
