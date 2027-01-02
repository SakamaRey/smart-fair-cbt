import { sql } from 'drizzle-orm';
import { expect, test } from 'vitest';
import { buildReport } from '../src/report.ts';
import { addStudent, call, guru, studentLogin, teacherCookie } from './helpers.ts';
import { db, resetDb } from './setup.ts';

const q = (id: number, topic: string) => ({ id, topic, level: 'Sedang', text: `S${id}`, options: ['a', 'b', 'c', 'd'], answer: 'A' });
// `choices`: opsi ASLI yang dipilih per soal (null = kosong); kertas tanpa acak opsi kecuali disebut.
const p = (name: string, choices: (number | null)[], seconds = 20, order = [0, 1, 2, 3]) => ({
  nis: name, name, className: '8A',
  paper: choices.map((_, i) => ({ q: i + 1, order })),
  answers: Object.fromEntries(choices.flatMap((c, i) => c === null ? [] : [[i + 1, { c: order.indexOf(c), doubt: false, rev: 1 }]])),
  times: Object.fromEntries(choices.map((_, i) => [i + 1, seconds])),
});

test('rata-rata, ketuntasan per topik, dan yang tidak mengerjakan', () => {
  const r = buildReport([q(1, 'Aljabar'), q(2, 'Aljabar'), q(3, 'Pecahan')],
    [p('a', [0, 0, 0], 20, [3, 2, 1, 0]), p('b', [0, 1, 0]), p('c', [1, 1, 0]), p('kosong', [null, null, null])], 75);
  expect(r.summary).toEqual({ average: 66.7, passed: 1, taken: 3, absent: 1 });
  expect(r.topics).toEqual([{ topic: 'Aljabar', percent: 33, questions: 2 }, { topic: 'Pecahan', percent: 100, questions: 1 }]);
  expect(r.items[1]).toMatchObject({ label: '2', percent: 33, choices: [1, 2, 0, 0], blank: 0, avgSeconds: 20 });
  expect(r.students.map((s) => [s.name, s.value])).toEqual([['a', 100], ['b', 67], ['c', 33]]);
});

test('soal ditandai hanya bila datanya cukup: terlalu sulit, pengecoh kuat, cek kunci', () => {
  const lima = (c: number[]) => c.map((x, i) => p(`s${i}`, [x]));
  expect(buildReport([q(1, 'T')], lima([1, 2, 3, 0]), 75).items[0].flags).toEqual([]);
  expect(buildReport([q(1, 'T')], lima([2, 2, 2, 2, 0]), 75).items[0].flags).toEqual(['sulit', 'pengecoh']);
  // Soal 1 dijawab benar justru oleh yang nilainya rendah.
  const atas = Array.from({ length: 5 }, (_, i) => p(`a${i}`, [1, 0, 0, 0]));
  const bawah = Array.from({ length: 5 }, (_, i) => p(`b${i}`, [0, 1, 1, 1]));
  expect(buildReport([1, 2, 3, 4].map((i) => q(i, 'T')), [...atas, ...bawah], 75).items[0].flags).toContain('kunci');
});

test('asal tebak: minimal 3 jawaban dan 30% di bawah 5 detik; tanpa data waktu tidak dituduh', () => {
  const soal = [1, 2, 3, 4].map((i) => q(i, 'T'));
  const cepat = p('cepat', [0, 0, 0, 0], 2);
  const lama = { ...p('lama', [0, 0, 0, 0]), times: {} };
  const r = buildReport(soal, [cepat, lama, p('biasa', [0, 0, 0, 0])], 75);
  expect(r.guessers).toEqual([{ nis: 'cepat', name: 'cepat', className: '8A', fast: 4, answered: 4 }]);
  expect(r.items[0].avgSeconds).toBe(11);
});

test('laporan: sesudah ujian, hanya pembuat, waktu per soal tersimpan, bisa disaring kelas', async () => {
  await resetDb();
  const sari = await teacherCookie();
  const bankId = (await call('POST', '/api/teacher/banks', { name: 'IPA' }, sari)).data.id;
  await call('POST', `/api/teacher/banks/${bankId}/questions`, { topic: 'Sel', text: 'S', options: ['a', 'b', 'c', 'd'], answer: 'A' }, sari);
  const groupIds = (await call('GET', `/api/teacher/banks/${bankId}/questions`, undefined, sari)).data.map((x: any) => x.groupId);
  const s = await addStudent(sari);
  const examId = (await call('POST', '/api/teacher/exams', { name: 'U', bankId, classIds: [s.classId], durationMin: 30, groupIds }, sari)).data.id;
  const report = (query = '', cookie = sari) => call('GET', `/api/teacher/exams/${examId}/report${query}`, undefined, cookie);
  await call('POST', `/api/teacher/exams/${examId}/open`, {}, sari);
  const budi = (await studentLogin('20240801')).cookie;
  await call('POST', '/api/student/change-password', { newPassword: 'rahasia99' }, budi);
  await call('POST', '/api/student/exams/join', { code: (await call('GET', `/api/teacher/exams/${examId}`, undefined, sari)).data.code }, budi);
  await call('POST', '/api/teacher/students', { nis: '20240999', name: 'Tidak Masuk', classId: s.classId }, sari);
  await call('POST', `/api/teacher/exams/${examId}/start`, {}, sari);
  const [{ paper }] = (await db.execute(sql`select paper from exam_participants`)) as any;
  const id = paper[0].q;
  const send = (times: object) => call('POST', `/api/student/exams/${examId}/answers`, { answers: [{ q: id, c: 0, doubt: false, rev: 1 }], times }, budi);
  expect((await send({ [id]: -1 })).status).toBe(400);
  await send({ [id]: 40 });
  await send({ [id]: 12, 999999: 5 });
  expect((await report()).status).toBe(409);
  await call('POST', `/api/teacher/exams/${examId}/end`, {}, sari);
  expect((await report()).data).toMatchObject({ name: 'U', kkm: 75, classNames: ['8A'], summary: { taken: 1, absent: 1, unsubmitted: 1 }, items: [{ avgSeconds: 40 }] });
  expect((await report('?class=9Z')).data.summary.taken).toBe(0);
  expect((await report('?kkm=500')).status).toBe(400);
  const lain = (await call('POST', '/api/teacher/register', { ...guru, email: 'b@x.id' })).cookie;
  expect((await report('', lain)).status).toBe(403);
});

test('versi serupa memakai satu nomor dengan huruf', () => {
  const r = buildReport([{ ...q(1, 'T'), groupId: 'g' }, { ...q(2, 'T'), groupId: 'g' }, { ...q(3, 'T'), groupId: 'h' }], [p('a', [0, 0, 0])], 75);
  expect(r.items.map((i) => i.label)).toEqual(['1A', '1B', '2']);
});

test('cek kunci tidak bergantung pada urutan nama dan tidak muncul dari selisih satu siswa', () => {
  const soal = [1, 2, 3].map((i) => q(i, 'T'));
  // Semua bernilai sama di soal lain: tidak ada kelompok atas/bawah yang bisa dibandingkan.
  const seri = Array.from({ length: 10 }, (_, i) => p(`s${i}`, [i < 5 ? 0 : 1, 0, 1]));
  expect(buildReport(soal, seri, 75).items[0].flags).not.toContain('kunci');
  expect(buildReport(soal, seri.toReversed(), 75).items[0].flags).not.toContain('kunci');
  // Atas benar 2 dari 3, bawah 3 dari 3 hanya selisih kecil (< 30%) bila kelompoknya 4: 3/4 vs 4/4.
  const kecil = [...[1, 0, 0, 0].map((c, i) => p(`a${i}`, [c, 0, 0])), ...[0, 0, 0, 0].map((c, i) => p(`b${i}`, [c, 1, 1])),
    ...[0, 1, 0, 1, 0, 1].map((c, i) => p(`t${i}`, [c, 0, 1]))];
  expect(buildReport(soal, kecil, 75).items[0].flags).not.toContain('kunci');
});
