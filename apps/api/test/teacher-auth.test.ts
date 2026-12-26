import { beforeEach, expect, test } from 'vitest';
import { call, guru } from './helpers.ts';
import { resetDb } from './setup.ts';

beforeEach(resetDb);

test('kode sekolah salah ditolak', async () => {
  expect((await call('POST', '/api/teacher/register', { ...guru, signupCode: 'x' })).status).toBe(403);
});
test('email ganda 409, tidak peka huruf besar', async () => {
  await call('POST', '/api/teacher/register', guru);
  expect((await call('POST', '/api/teacher/register', { ...guru, email: 'SARI@smpn1.sch.id' })).status).toBe(409);
});
test('sandi pendek 400', async () => {
  expect((await call('POST', '/api/teacher/register', { ...guru, password: '1234567' })).status).toBe(400);
});
test('body rusak 400', async () => {
  expect((await call('POST', '/api/teacher/login', 'bukan objek')).status).toBe(400);
});
test('login memberi cookie httpOnly, logout mematikannya', async () => {
  await call('POST', '/api/teacher/register', guru);
  const res = await call('POST', '/api/teacher/login', { email: guru.email, password: guru.password });
  expect(res.status).toBe(200);
  expect(res.setCookie).toContain('HttpOnly');
  expect((await call('GET', '/api/me', undefined, res.cookie)).data.role).toBe('teacher');
  await call('POST', '/api/logout', {}, res.cookie);
  expect((await call('GET', '/api/me', undefined, res.cookie)).status).toBe(401);
});
