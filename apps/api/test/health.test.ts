import { expect, test } from 'vitest';
import { createApp } from '../src/app.ts';
import { db } from './setup.ts';

test('health', async () => {
  const res = await createApp(db, { signupCode: 'x', uploadDir: '/tmp' }).request('/api/health');
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});
