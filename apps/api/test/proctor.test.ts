import { sql } from 'drizzle-orm';
import { beforeEach, expect, test } from 'vitest';
import { assess } from '../src/integrity.ts';
import { addStudent, call, guru, studentLogin, teacherCookie } from './helpers.ts';
import { db, resetDb } from './setup.ts';

const ev = (seconds: number, received = '2026-01-01T00:00:00Z') => ({ id: String(Math.random()), at: received, received, seconds });

test('skor: dua keluar singkat gratis, lewat toleransi mengurangi, label mengikuti skor', () => {
  expect(assess([ev(5), ev(10)], 10, null)).toEqual({ score: 100, level: 'aman', leaves: 2 });
  expect(assess([ev(5), ev(5), ev(5)], 10, null).score).toBe(97);
  expect(assess([ev(35)], 10, null)).toMatchObject({ score: 86, level: 'cek' });
  expect(assess([ev(900), ev(900), ev(900)], 10, null)).toMatchObject({ score: 10, level: 'risiko' });
  expect(assess(Array(20).fill(ev(900)), 10, null).score).toBe(0);
  expect(assess([ev(900)], 10, new Date('2026-01-02'))).toEqual({ score: 100, level: 'aman', leaves: 0 });
});

let sari: string, budi: string, examId: number;
const detail = async (cookie = sari) => (await call('GET', `/api/teacher/exams/${examId}`, undefined, cookie)).data;
const send = (events: object[]) => call('POST', `/api/student/exams/${examId}/events`, { events }, budi);
const status = async () => (await call('GET', `/api/student/exams/${examId}/status`, undefined, budi)).data;
const act = async (action: string, cookie = sari) => {
  const { id } = (await detail()).participants[0];
  return call('POST', `/api/teacher/exams/${examId}/participants/${id}/${action}`, {}, cookie);
};
const start = () => call('POST', `/api/teacher/exams/${examId}/start`, {}, sari);

beforeEach(async () => {
  await resetDb();
  sari = await teacherCookie();
  const bankId = (await call('POST', '/api/teacher/banks', { name: 'IPA' }, sari)).data.id;
  await call('POST', `/api/teacher/banks/${bankId}/questions`, { topic: 'T', text: 'S', options: ['a', 'b', 'c', 'd'], answer: 'A' }, sari);
  const groupIds = (await call('GET', `/api/teacher/banks/${bankId}/questions`, undefined, sari)).data.map((q: any) => q.groupId);
  const s = await addStudent(sari);
  examId = (await call('POST', '/api/teacher/exams', { name: 'U', bankId, classIds: [s.classId], durationMin: 30, groupIds, graceSec: 20 }, sari)).data.id;
  await call('POST', `/api/teacher/exams/${examId}/open`, {}, sari);
  budi = (await studentLogin('20240801')).cookie;
  await call('POST', '/api/student/change-password', { newPassword: 'rahasia99' }, budi);
  await call('POST', '/api/student/exams/join', { code: (await detail()).code }, budi);
});

test('kejadian hanya dicatat setelah Mulai, tidak dobel, dan isian ngawur ditolak', async () => {
  const e = { id: 'a1', ago: 60_000, seconds: 40 };
  expect((await send([e])).status).toBe(409);
  await start();
  await db.execute(sql`update exams set started_at = now() - interval '5 minutes'`);
  for (const bad of [{ ...e, seconds: -1 }, { ...e, seconds: 'x' }, { ...e, id: '' }, { ...e, ago: -5 }])
    expect((await send([bad])).status).toBe(400);
  await send([e]);
  await send([{ ...e, seconds: 25 }]);
  await send([{ ...e, seconds: 40 }]);
  await send([{ ...e, seconds: 3 }]);
  const d = await detail();
  expect(d.graceSec).toBe(20);
  expect(d.participants[0].events).toHaveLength(1);
  expect(d.participants[0].integrity).toEqual({ score: 86, level: 'cek', leaves: 1 });
  expect(Date.now() - Date.parse(d.participants[0].events[0].at)).toBeGreaterThan(59_000);
});

test('tandai aman mengulang skor tanpa menghapus riwayat; peringatan sampai ke siswa', async () => {
  await start();
  await send([{ id: 'a1', ago: 0, seconds: 40 }]);
  expect((await status()).warnedAt).toBeNull();
  expect((await act('warn')).status).toBe(200);
  expect((await status()).warnedAt).not.toBeNull();
  expect((await act('safe')).status).toBe(200);
  const p = (await detail()).participants[0];
  expect(p.integrity.score).toBe(100);
  expect(p.events).toHaveLength(1);
});

test('status koneksi dan perangkat terlihat; guru lain tidak melihat catatan dan tidak bisa bertindak', async () => {
  await start();
  expect((await detail()).participants[0].online).toBe(false);
  await status();
  expect((await detail()).participants[0]).toMatchObject({ online: true, device: expect.any(String) });
  const lain = (await call('POST', '/api/teacher/register', { ...guru, email: 'b@x.id' })).cookie;
  expect((await detail(lain)).participants[0].events).toBeUndefined();
  expect((await act('warn', lain)).status).toBe(403);
  expect((await status()).graceSec).toBe(20);
});

test('waktu sesudah ujian berakhir tidak dihitung; kejadian yang memanjang dinilai lagi', async () => {
  await start();
  await db.execute(sql`update exams set started_at = now() - interval '30 minutes', ends_at = now() - interval '60 seconds'`);
  await send([{ id: 'habis', ago: 75_000, seconds: 900 }, { id: 'sesudah', ago: 10_000, seconds: 10 }]);
  expect((await detail()).participants[0].events).toMatchObject([{ id: 'habis', seconds: 15 }]);
  await act('safe');
  await db.execute(sql`update exams set ends_at = now() + interval '10 minutes'`);
  await send([{ id: 'habis', ago: 75_000, seconds: 70 }]);
  expect((await detail()).participants[0].integrity.leaves).toBe(1);
});
