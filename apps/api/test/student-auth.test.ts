import { beforeEach, expect, test } from 'vitest';
import { sql } from 'drizzle-orm';
import { addStudent, call, studentLogin, teacherCookie } from './helpers.ts';
import { db, resetDb } from './setup.ts';

beforeEach(async () => { await resetDb(); await addStudent(await teacherCookie()); });

test('salah ke-5 mengunci 5 menit, sandi benar pun ditolak', async () => {
  for (let i = 0; i < 4; i++) expect((await studentLogin('salah')).status).toBe(401);
  expect((await studentLogin('salah')).status).toBe(423);
  expect((await studentLogin('20240801')).status).toBe(423);
  await db.execute(sql`update students set locked_until = now() - interval '1 second'`);
  expect((await studentLogin('20240801')).status).toBe(200);
});

test('perangkat kedua 409, perangkat sama boleh login ulang', async () => {
  expect((await studentLogin('20240801')).status).toBe(200);
  expect((await studentLogin('20240801', 'hp-2')).status).toBe(409);
  expect((await studentLogin('20240801')).status).toBe(200);
});

test('dua perangkat bersamaan: hanya satu berhasil', async () => {
  const res = await Promise.all([studentLogin('20240801', 'a'), studentLogin('20240801', 'b')]);
  expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
});

test('wajib ganti sandi sebelum memakai API siswa', async () => {
  const { cookie } = await studentLogin('20240801');
  expect((await call('GET', '/api/student/profile', undefined, cookie)).status).toBe(403);
  const change = (newPassword: string) => call('POST', '/api/student/change-password', { newPassword }, cookie);
  expect((await change('20240801')).status).toBe(400);
  expect((await change('12345')).status).toBe(400);
  expect((await change('sandibaru')).status).toBe(200);
  expect((await call('GET', '/api/student/profile', undefined, cookie)).data).toEqual({ name: 'Budi', nis: '20240801', className: '8A' });
  expect((await change('lagilagi')).status).toBe(403);
  expect((await studentLogin('sandibaru')).data).toEqual({ mustChangePassword: false });
  const rows = await db.execute(sql`select activated_at from students`);
  expect(rows[0].activated_at).not.toBeNull();
});
