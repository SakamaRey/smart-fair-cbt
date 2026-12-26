import { beforeEach, describe, expect, test } from 'vitest';
import { hashPassword, verifyPassword } from '../src/auth/password.ts';
import { createSession, readSession } from '../src/auth/session.ts';
import { authSessions } from '../src/db/schema.ts';
import { db, resetDb } from './setup.ts';

beforeEach(resetDb);

describe('sandi', () => {
  test('hash bergaram dan dapat diverifikasi', async () => {
    const [a, b] = [await hashPassword('rahasia1'), await hashPassword('rahasia1')];
    expect(a).not.toBe(b);
    expect(await verifyPassword('rahasia1', a)).toBe(true);
    expect(await verifyPassword('rahasia1', b)).toBe(true);
    expect(await verifyPassword('salah', a)).toBe(false);
  });
});

describe('sesi', () => {
  const who = { role: 'teacher' as const, userId: 1, deviceId: 'd', userAgent: 'ua' };
  test('token tidak disimpan mentah', async () => {
    const token = await createSession(db, who);
    const [row] = await db.select().from(authSessions);
    expect(row.tokenHash).not.toBe(token);
    expect((await readSession(db, token))?.userId).toBe(1);
  });
  test('sesi kedaluwarsa setelah 12 jam', async () => {
    const token = await createSession(db, who);
    expect(await readSession(db, token, new Date(Date.now() + 11 * 3600_000))).not.toBeNull();
    expect(await readSession(db, token, new Date(Date.now() + 13 * 3600_000))).toBeNull();
  });
});
