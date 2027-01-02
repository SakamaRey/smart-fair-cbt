import { rename } from 'node:fs/promises';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { beforeEach, expect, test } from 'vitest';
import { exams } from '../src/db/schema.ts';
import { addStudent, app, call, guru, studentLogin, teacherCookie, uploadDir } from './helpers.ts';
import { db, resetDb } from './setup.ts';

let sari: string;
let bankId: number;
const soal = (text: string, extra: object = {}) => ({ topic: 'Sel', text, options: ['satu', 'dua', 'tiga', 'empat'], answer: 'B', ...extra });
const row = (text: string, group = '') => ({ topic: 'Sel', text, a: 'w', b: 'x', c: 'y', d: 'z', answer: 'A', group });
const list = async (cookie = sari) => (await call('GET', `/api/teacher/banks/${bankId}/questions`, undefined, cookie)).data as any[];
const importRows = (rows: object[], cookie = sari) => call('POST', `/api/teacher/banks/${bankId}/import`, { rows }, cookie);
const other = async () => (await call('POST', '/api/teacher/register', { ...guru, email: 'b@x.id' })).cookie;

beforeEach(async () => {
  await resetDb();
  sari = await teacherCookie();
  bankId = (await call('POST', '/api/teacher/banks', { name: 'IPA' }, sari)).data.id;
});

async function exam(classId: number, image?: string) {
  await call('POST', `/api/teacher/banks/${bankId}/questions`, soal('S1', { image }), sari);
  const groupIds = (await list()).map((q) => q.groupId);
  const { data } = await call('POST', '/api/teacher/exams', { name: 'UH', bankId, classIds: [classId], durationMin: 5, groupIds }, sari);
  await call('POST', `/api/teacher/exams/${data.id}/open`, {}, sari);
  const [e] = await db.select().from(exams).where(eq(exams.id, data.id));
  return e;
}
async function student(nis = '20240801') {
  const { cookie } = await studentLogin(nis, `hp-${nis}`, nis);
  await call('POST', '/api/student/change-password', { newPassword: 'rahasia99' }, cookie);
  return cookie;
}
const act = (id: number, action: string) => call('POST', `/api/teacher/exams/${id}/${action}`, {}, sari);

test('"Akhiri" pada sesi yang waktunya sudah habis tidak membuka lagi pengiriman', async () => {
  const { classId } = await addStudent(sari);
  const e = await exam(classId);
  const siswa = await student();
  await call('POST', '/api/student/exams/join', { code: e.code }, siswa);
  await act(e.id, 'start');
  const ended = new Date(Date.now() - 115 * 60_000);
  await db.update(exams).set({ startedAt: new Date(Date.now() - 120 * 60_000), endsAt: ended }).where(eq(exams.id, e.id));
  expect((await act(e.id, 'end')).status).toBe(409);
  const [after] = await db.select().from(exams).where(eq(exams.id, e.id));
  expect(after.endsAt).toEqual(ended);
  expect((await call('POST', `/api/student/exams/${e.id}/answers`, { answers: [], submit: true }, siswa)).status).toBe(409);
});

test('impor tidak memasukkan soal ke kelompok milik guru lain', async () => {
  await importRows([row('Soal A', '1')]);
  const b = await other();
  await importRows([row('Soal A', '1'), row('Soal B', '1')], b);
  expect(new Set((await list()).map((q) => q.groupId)).size).toBe(2);
});

test('impor ulang: soal kembar baru di atas soal lama tetap satu kelompok', async () => {
  await importRows([row('Asli', 'K1')]);
  await importRows([row('Kembaran', 'K1'), row('Asli', 'K1')]);
  expect(new Set((await list()).map((q) => q.groupId)).size).toBe(1);
});

test('jumlah tidak hadir tidak berubah setelah ujian', async () => {
  const { classId } = await addStudent(sari);
  const ani = await addStudent(sari, '20240802');
  const e = await exam(classId);
  await call('POST', '/api/student/exams/join', { code: e.code }, await student());
  await act(e.id, 'start');
  await act(e.id, 'end');
  const absent = async () => (await call('GET', `/api/teacher/exams/${e.id}/report`, undefined, sari)).data.summary.absent;
  expect(await absent()).toBe(2); // Budi masuk tapi tidak menjawab, Ani tidak masuk
  await call('DELETE', `/api/teacher/students/${ani.id}`, undefined, sari);
  await addStudent(sari, '20240803');
  await addStudent(sari, '20240804');
  expect(await absent()).toBe(2); // Budi masuk tapi tidak menjawab, Ani tidak masuk
});

test('nama kelas tidak membedakan huruf besar kecil', async () => {
  await call('POST', '/api/teacher/classes', { name: '8A' }, sari);
  expect((await call('POST', '/api/teacher/classes', { name: '8a' }, sari)).status).toBe(409);
  await call('POST', '/api/teacher/students/import', { rows: [
    { nis: '1', name: 'A', className: '8a' }, { nis: '2', name: 'B', className: '9B' }, { nis: '3', name: 'C', className: '9b' },
  ] }, sari);
  const classes = (await call('GET', '/api/teacher/classes', undefined, sari)).data;
  expect(classes.map((c: any) => [c.name, c.studentCount])).toEqual([['8A', 1], ['9B', 2]]);
});

test('gambar yang sempat gagal dibaca muncul lagi setelah file kembali', async () => {
  const form = new FormData();
  form.set('file', new File([new Uint8Array(await sharp({ create: { width: 20, height: 20, channels: 3, background: '#f00' } }).png().toBuffer())], 'a.png'));
  const { image } = await (await app.request('/api/teacher/images', { method: 'POST', headers: { cookie: sari }, body: form })).json() as any;
  const { classId } = await addStudent(sari);
  const e = await exam(classId, image);
  const siswa = await student();
  await call('POST', '/api/student/exams/join', { code: e.code }, siswa);
  const size = async () => (await call('GET', `/api/student/exams/${e.id}/package`, undefined, siswa)).data.data.length;
  await rename(join(uploadDir, image), join(uploadDir, 'simpan'));
  const without = await size();
  await rename(join(uploadDir, 'simpan'), join(uploadDir, image));
  expect(await size()).toBeGreaterThan(without);
});

test('isian aneh dijawab 400, bukan 500', async () => {
  const { classId } = await addStudent(sari);
  const e = await exam(classId);
  const siswa = await student();
  await call('POST', '/api/student/exams/join', { code: e.code }, siswa);
  await act(e.id, 'start');
  const cases: [string, object, string?][] = [
    ['/api/student/login', { nis: '1\u0000', password: 'x', deviceId: 'd' }],
    ['/api/teacher/login', { email: 'a\u0000@x.id', password: 'x' }],
    ['/api/teacher/students', { nis: '9', name: 'a\u0000b', classId }, sari],
    ['/api/teacher/exams', { name: 'x', bankId, classIds: [3000000000], durationMin: 60 }, sari],
    [`/api/teacher/banks/${bankId}/questions`, soal('q', { level: { toString: 1 } }), sari],
    [`/api/teacher/banks/${bankId}/questions`, soal('q', { answer: { toString: 1 } }), sari],
    [`/api/student/exams/${e.id}/answers`, { answers: [null] }, siswa],
    [`/api/student/exams/${e.id}/events`, { events: [null] }, siswa],
  ];
  for (const [path, data, cookie] of cases) {
    const { status } = await call('POST', path, data, cookie);
    expect([path, status < 500]).toEqual([path, true]);
  }
  const lone = await call('POST', `/api/teacher/banks/${bankId}/questions`, soal('q', { options: ['a\ud800', 'b', 'c', 'd'] }), sari);
  expect(lone.status).toBeLessThan(500);
  const multi = await app.request('/api/teacher/images', { method: 'POST', headers: { cookie: sari, 'content-type': 'multipart/form-data; boundary=xx' }, body: 'sampah' });
  expect(multi.status).toBe(400);
});

test('bank soal yang dibuat bersamaan tidak kembar dan tidak 500', async () => {
  const results = await Promise.all(['Bahasa', 'bahasa', 'BAHASA', 'Bahasa', 'bahasa', 'BAHASA']
    .map((name) => call('POST', '/api/teacher/banks', { name }, sari)));
  expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409, 409]);
});
