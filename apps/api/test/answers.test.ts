import { sql } from 'drizzle-orm';
import { beforeEach, expect, test } from 'vitest';
import { addStudent, call, guru, studentLogin, teacherCookie } from './helpers.ts';
import { db, resetDb } from './setup.ts';

let sari: string, budi: string, examId: number, qids: number[], right: number[], studentId: number;

const post = (answers: object[], submit = false, cookie = budi) =>
  call('POST', `/api/student/exams/${examId}/answers`, { answers, submit }, cookie);
const status = async () => (await call('GET', `/api/student/exams/${examId}/status`, undefined, budi)).data;
const detail = async (cookie = sari) => (await call('GET', `/api/teacher/exams/${examId}`, undefined, cookie)).data;
const late = (minutes: number) => db.execute(sql.raw(`update exams set ends_at = now() - interval '${minutes} minutes'`));

async function setup(showScore = true) {
  await resetDb();
  sari = await teacherCookie();
  const bankId = (await call('POST', '/api/teacher/banks', { name: 'IPA' }, sari)).data.id;
  for (const n of [1, 2, 3, 4])
    await call('POST', `/api/teacher/banks/${bankId}/questions`, { topic: 'T', text: `S${n}`, options: ['benar', 'x', 'y', 'z'], answer: 'A' }, sari);
  const groupIds = (await call('GET', `/api/teacher/banks/${bankId}/questions`, undefined, sari)).data.map((q: any) => q.groupId);
  const s = await addStudent(sari);
  studentId = s.id;
  examId = (await call('POST', '/api/teacher/exams', { name: 'U', bankId, classIds: [s.classId], durationMin: 30, groupIds, showScore }, sari)).data.id;
  await call('POST', `/api/teacher/exams/${examId}/open`, {}, sari);
  budi = (await studentLogin('20240801')).cookie;
  await call('POST', '/api/student/change-password', { newPassword: 'rahasia99' }, budi);
  await call('POST', '/api/student/exams/join', { code: (await detail()).code }, budi);
  // posisi opsi "benar" di kertas siswa, dibaca langsung dari database
  const [p] = (await db.execute(sql`select paper from exam_participants`)) as any;
  qids = p.paper.map((x: any) => x.q);
  right = p.paper.map((x: any) => x.order.indexOf(0));
}
const start = () => call('POST', `/api/teacher/exams/${examId}/start`, {}, sari);
const a = (i: number, correct: boolean, rev = 1) => ({ q: qids[i], c: correct ? right[i] : (right[i] + 1) % 4, doubt: false, rev });

beforeEach(() => setup());

test('sebelum Mulai ditolak; isian ngawur ditolak', async () => {
  expect((await post([a(0, true)])).status).toBe(409);
  await start();
  for (const bad of [{ ...a(0, true), q: 999999 }, { ...a(0, true), c: 4 }, { ...a(0, true), rev: 0 }])
    expect((await post([bad])).status).toBe(400);
});

test('nilai dihitung di server sesuai urutan opsi siswa; revisi lama tidak menimpa', async () => {
  await start();
  await post([a(0, true, 2), a(1, true), a(2, false)]);
  await post([a(0, false, 1)]);
  expect((await status()).answers[qids[0]].c).toBe(right[0]);
  expect((await status()).score).toBeUndefined();
  expect((await post([], true)).data).toMatchObject({ submitted: true });
  expect((await status()).score).toEqual({ value: 50, correct: 2, total: 4 });
  expect((await detail()).participants[0]).toMatchObject({ answered: 3, submitted: true, value: 50 });
});

test('sesudah dikumpulkan jawaban terkunci, kirim ulang tetap sukses', async () => {
  await start();
  await post([a(0, true)], true);
  expect((await post([a(1, true, 5)], true)).data).toMatchObject({ submitted: true });
  expect((await status()).score.correct).toBe(1);
  expect((await call('POST', '/api/logout', {}, budi)).status).toBe(200);
});

test('diterima sampai 10 menit; sesudahnya butuh izin susulan', async () => {
  await start();
  await late(9);
  expect((await post([a(0, true)])).status).toBe(200);
  await late(11);
  expect((await post([a(1, true)])).status).toBe(409);
  const { id } = (await detail()).participants[0];
  expect((await call('POST', `/api/teacher/exams/${examId}/participants/${id}/late`, {}, sari)).status).toBe(200);
  expect((await post([a(1, true)], true)).status).toBe(200);
  expect((await status()).score.correct).toBe(2);
});

test('nilai disembunyikan bila guru memilih begitu; guru lain tidak melihat nilai', async () => {
  await setup(false);
  await start();
  await post([a(0, true)], true);
  expect((await status()).score).toBeUndefined();
  expect((await detail()).participants[0].value).toBe(25);
  const lain = (await call('POST', '/api/teacher/register', { ...guru, email: 'b@x.id' })).cookie;
  expect((await detail(lain)).participants[0].value).toBeUndefined();
});

test('menghapus siswa tidak menghapus nilai', async () => {
  await start();
  await post([a(0, true)], true);
  await call('DELETE', `/api/teacher/students/${studentId}`, undefined, sari);
  expect((await detail()).participants[0]).toMatchObject({ nis: '20240801', name: 'Budi', className: '8A', value: 25 });
});

test('sesudah ujian selesai peserta bisa membuka lagi lewat kode, yang bukan peserta tidak', async () => {
  await start();
  const code = (await detail()).code;
  await call('POST', `/api/teacher/exams/${examId}/end`, {}, sari);
  expect((await call('POST', '/api/student/exams/join', { code }, budi)).data).toEqual({ examId });
  await db.execute(sql`delete from exam_participants`);
  expect((await call('POST', '/api/student/exams/join', { code }, budi)).status).toBe(404);
});
