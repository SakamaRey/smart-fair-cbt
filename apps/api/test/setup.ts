import { sql } from 'drizzle-orm';
import { connect, runMigrations } from '../src/db/client.ts';

export const db = connect(process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/cbt_test');

export async function resetDb() {
  await runMigrations(db);
  await db.execute(sql`truncate questions, banks, auth_sessions, students, classes, teachers restart identity cascade`);
}
