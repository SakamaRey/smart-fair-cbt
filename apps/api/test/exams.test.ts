import { createDecipheriv } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { beforeEach, expect, test } from 'vitest';
import { addStudent, call, guru, studentLogin, teacherCookie } from './helpers.ts';
import { db, resetDb } from './setup.ts';

let sari: string;
let bankId: number;
let classId: number;
let groups: string[];

const soal = (topic: string, text: string) => ({ topic, text, options: ['satu', 'dua', 'tiga', 'empat'], answer: 'B' });
const addQ = (q: object) => call('POST', `/api/teacher/banks/${bankId}/questions`, q, sari);

beforeEach(async () => {
  await resetDb();
  sari = await teacherCookie();
  bankId = (await call('POST', '/api/teacher/banks', { name: 'IPA' }, sari)).data.id;
  const first = (await addQ(soal('Sel', 'S1'))).data.id;
  await call('POST', `/api/teacher/questions/${first}/version`, soal('Sel', 'S1 versi 2'), sari);
  await addQ(soal('Sel', 'S2'));
  await addQ(soal('Gaya', 'G1'));
  groups = [...new Set<string>((await call('GET', `/api/teacher/banks/${bankId}/questions`, undefined, sari)).data.map((q: any) => q.groupId))];
  classId = (await addStudent(sari)).classId;
});

const make = (extra: object = {}) =>
  call('POST', '/api/teacher/exams', { name: 'UH 1', bankId, classIds: [classId], durationMin: 60, groupIds: groups, ...extra }, sari);
const detail = async (id: number) => (await call('GET', `/api/teacher/exams/${id}`, undefined, sari)).data;
const act = (id: number, action: string, cookie = sari) => call('POST', `/api/teacher/exams/${id}/${action}`, {}, cookie);

async function student(nis = '20240801') {
  const { cookie } = await studentLogin(nis, `hp-${nis}`, nis);
  await call('POST', '/api/student/change-password', { newPassword: 'rahasia99' }, cookie);
  return cookie;
}
const join = (code: string, cookie: string) => call('POST', '/api/student/exams/join', { code }, cookie);
const pkg = async (id: number, cookie: string) => (await call('GET', `/api/student/exams/${id}/package`, undefined, cookie)).data;
const status = async (id: number, cookie: string) => (await call('GET', `/api/student/exams/${id}/status`, undefined, cookie)).data;

function decrypt(p: { iv: string; data: string }, key: string) {
  const data = Buffer.from(p.data, 'base64');
  const d = createDecipheriv('aes-256-gcm', Buffer.from(key, 'base64'), Buffer.from(p.iv, 'base64'));
  d.setAuthTag(data.subarray(-16));
  return JSON.parse(Buffer.concat([d.update(data.subarray(0, -16)), d.final()]).toString());
}

test('satu nomor per kelompok versi; kode 6 karakter', async () => {
  const { data, status: s } = await make();
  expect(s).toBe(201);
  const d = await detail(data.id);
  expect(d).toMatchObject({ status: 'draft', questionCount: 3, invited: 1, mine: true });
  expect(d.code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
});

test('pilih acak per topik; isian salah ditolak', async () => {
  const ok = await make({ groupIds: undefined, random: [{ topic: 'Sel', count: 2 }] });
  expect((await detail(ok.data.id)).questionCount).toBe(2);
  expect((await make({ groupIds: undefined, random: [{ topic: 'Sel', count: 3 }] })).status).toBe(400);
  expect((await make({ groupIds: [] })).status).toBe(400);
  expect((await make({ classIds: [] })).status).toBe(400);
  expect((await make({ durationMin: 0 })).status).toBe(400);
});

test('alur status berurutan dan hanya pembuat', async () => {
  const { id } = (await make()).data;
  expect((await act(id, 'start')).status).toBe(409);
  const lain = (await call('POST', '/api/teacher/register', { ...guru, email: 'b@x.id' })).cookie;
  expect((await act(id, 'open', lain)).status).toBe(403);
  expect((await act(id, 'open')).status).toBe(200);
  expect((await act(id, 'start')).status).toBe(200);
  expect((await act(id, 'open')).status).toBe(409);
  expect((await act(id, 'end')).status).toBe(200);
  expect((await detail(id)).status).toBe('ended');
});

test('gabung: draf tidak ditemukan, kelas lain ditolak, kode tidak peka huruf', async () => {
  const { id } = (await make()).data;
  const { code } = await detail(id);
  const budi = await student();
  expect((await join(code, budi)).status).toBe(404);
  await act(id, 'open');
  expect((await join(` ${code.toLowerCase()} `, budi)).data).toEqual({ examId: id });
  const k = (await call('POST', '/api/teacher/classes', { name: '9Z' }, sari)).data.id;
  await call('POST', '/api/teacher/students', { nis: '555', name: 'Lain', classId: k }, sari);
  const lain = await student('555');
  expect((await join(code, lain)).status).toBe(403);
  expect((await call('GET', `/api/student/exams/${id}/package`, undefined, lain)).status).toBe(404);
  expect((await detail(id)).participants).toMatchObject([{ nis: '20240801', name: 'Budi' }]);
});

test('kunci baru diberikan setelah Mulai; paket tanpa kunci jawaban dan tetap sama', async () => {
  const { id } = (await make()).data;
  await act(id, 'open');
  const budi = await student();
  await join((await detail(id)).code, budi);
  const before = await pkg(id, budi);
  expect(JSON.stringify(before)).not.toContain('satu');
  expect((await status(id, budi)).key).toBeUndefined();
  await act(id, 'start');
  const s = await status(id, budi);
  expect(Date.parse(s.endsAt) - Date.parse(s.serverNow)).toBeGreaterThan(59 * 60_000);
  const paper = decrypt(before, s.key);
  expect(paper.questions).toHaveLength(3);
  expect(Object.keys(paper.questions[0]).sort()).toEqual(['id', 'image', 'options', 'text', 'topic']);
  expect([...paper.questions[0].options].sort()).toEqual(['dua', 'empat', 'satu', 'tiga']);
  expect(decrypt(await pkg(id, budi), s.key)).toEqual(paper);
});

test('perubahan bank soal tidak mengubah ujian', async () => {
  const { id } = (await make()).data;
  for (const q of (await call('GET', `/api/teacher/banks/${bankId}/questions`, undefined, sari)).data)
    await call('DELETE', `/api/teacher/questions/${q.id}`, undefined, sari);
  await call('DELETE', `/api/teacher/banks/${bankId}`, undefined, sari);
  expect((await detail(id)).questionCount).toBe(3);
});

test('selama berlangsung siswa tidak bisa keluar; setelah waktu habis bisa, kunci tidak diberikan', async () => {
  const { id } = (await make()).data;
  await act(id, 'open');
  const budi = await student();
  await join((await detail(id)).code, budi);
  await act(id, 'start');
  expect((await call('POST', '/api/logout', {}, budi)).status).toBe(409);
  await db.execute(sql`update exams set ends_at = now() - interval '1 second'`);
  expect((await status(id, budi)).status).toBe('ended');
  expect((await status(id, budi)).key).toBeUndefined();
  expect((await join((await detail(id)).code, budi)).status).toBe(404);
  expect((await call('POST', '/api/logout', {}, budi)).status).toBe(200);
});

test('Batalkan hanya untuk lobby, tidak bisa menghentikan ujian berjalan', async () => {
  const { id } = (await make()).data;
  await act(id, 'open');
  await act(id, 'start');
  expect((await act(id, 'cancel')).status).toBe(409);
  expect((await detail(id)).status).toBe('running');
});

test('guru melihat jumlah perangkat yang sudah menyimpan soal', async () => {
  const { id } = (await make()).data;
  await act(id, 'open');
  const budi = await student();
  await join((await detail(id)).code, budi);
  expect(await detail(id)).toMatchObject({ joined: 1, ready: 0 });
  const { paperId } = await pkg(id, budi);
  expect((await status(id, budi)).paperId).toBe(paperId);
  expect((await call('POST', `/api/student/exams/${id}/ready`, {}, budi)).status).toBe(200);
  expect((await detail(id)).ready).toBe(1);
});
