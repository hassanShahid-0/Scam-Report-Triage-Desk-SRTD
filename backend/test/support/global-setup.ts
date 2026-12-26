import * as dotenv from 'dotenv';
import { resolve } from 'path';
import { DataSource } from 'typeorm';
import { buildTypeOrmOptions } from '../../src/config/typeorm.config';
import { emptyDatabase, ensureTestDatabase, testDatabaseName } from './database';

/** Runs once before all e2e tests: an empty test database with every migration applied. */
export default async function globalSetup(): Promise<void> {
  dotenv.config({ path: resolve(__dirname, '../../.env') });
  // Variables set here win over backend/.env, so the app under test uses the test database too.
  process.env.DATABASE_URL = '';
  const name = testDatabaseName();
  process.env.TEST_DB_NAME = name;
  process.env.DB_NAME = name;

  await ensureTestDatabase(name);
  const dataSource = new DataSource(buildTypeOrmOptions(process.env));
  await dataSource.initialize();
  try {
    await emptyDatabase(dataSource);
    await dataSource.runMigrations();
  } finally {
    await dataSource.destroy();
  }
}
