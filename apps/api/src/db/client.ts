import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

export function connect(url: string) {
  const client = postgres(url, { onnotice: () => {} });
  return drizzle(client);
}
export type Db = ReturnType<typeof connect>;

export const runMigrations = (db: Db) =>
  migrate(db, { migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)) });
