import { db, resetDb } from './setup.ts';

await resetDb();
await db.$client.end();
