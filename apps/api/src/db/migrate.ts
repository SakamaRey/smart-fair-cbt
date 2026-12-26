import { connect, runMigrations } from './client.ts';

const db = connect(process.env.DATABASE_URL!);
await runMigrations(db);
await db.$client.end();
console.log('Migrasi selesai.');
