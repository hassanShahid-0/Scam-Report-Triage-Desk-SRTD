import { DataSource, DataSourceOptions } from 'typeorm';
import { buildTypeOrmOptions } from '../../src/config/typeorm.config';

/**
 * The e2e tests wipe their database, so they never use the one from .env: they use TEST_DB_NAME, or
 * DB_NAME with "_test" added. Any other name is refused.
 */
export function testDatabaseName(): string {
  const name = process.env.TEST_DB_NAME || `${process.env.DB_NAME ?? 'srtd'}_test`;
  if (!/^\w+_(test|e2e)$/.test(name)) {
    throw new Error(`Refusing to run: the test database "${name}" must end in _test or _e2e`);
  }
  return name;
}

/** Creates the test database if that is possible. */
export async function ensureTestDatabase(name: string): Promise<void> {
  const server = new DataSource({
    ...buildTypeOrmOptions(process.env),
    database: 'postgres',
    entities: [],
    migrations: [],
  } as DataSourceOptions);
  await server.initialize();
  try {
    const found = await server.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (found.length === 0) await server.query(`CREATE DATABASE "${name}"`);
  } catch (err) {
    throw new Error(
      `The test database "${name}" does not exist and could not be created (${(err as Error).message}). ` +
        'Run "npm run db:create" once in the project folder, then start the tests again.',
      { cause: err },
    );
  } finally {
    await server.destroy();
  }
}

/** Drops everything in the test database. Checks the name again on the open connection. */
export async function emptyDatabase(dataSource: DataSource): Promise<void> {
  const [{ name }] = await dataSource.query('SELECT current_database() AS name');
  if (name !== testDatabaseName()) throw new Error(`Refusing to empty the database "${name}"`);
  await dataSource.query('DROP SCHEMA public CASCADE');
  await dataSource.query('CREATE SCHEMA public');
}
