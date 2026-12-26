import { Hono } from 'hono';
import type { Db } from './db/client.ts';

export function createApp(db: Db, config: { signupCode: string }) {
  const app = new Hono();
  app.get('/api/health', (c) => c.json({ ok: true }));
  return app;
}
