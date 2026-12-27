import { beforeEach, expect, test } from 'vitest';
import { createApp } from '../src/app.ts';
import { db, resetDb } from './setup.ts';

beforeEach(resetDb);

const post = (app: ReturnType<typeof createApp>, path: string, body: unknown) =>
  app.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('tebakan kode sekolah dibatasi: 10 kali gagal lalu 429, kode benar pun ditolak', async () => {
  const app = createApp(db, { signupCode: 'KODE-SEKOLAH-PANJANG', uploadDir: '/tmp' });
  const daftar = (signupCode: string) =>
    post(app, '/api/teacher/register', { name: 'X', email: 'x@y.id', password: 'sandipanjang', signupCode });
  for (let i = 0; i < 10; i++) expect((await daftar('salah')).status).toBe(403);
  expect((await daftar('KODE-SEKOLAH-PANJANG')).status).toBe(429);
});

test('tebakan sandi guru dibatasi', async () => {
  const app = createApp(db, { signupCode: 'x', uploadDir: '/tmp' });
  const masuk = () => post(app, '/api/teacher/login', { email: 'a@b.id', password: 'salah' });
  for (let i = 0; i < 10; i++) expect((await masuk()).status).toBe(401);
  expect((await masuk()).status).toBe(429);
});
