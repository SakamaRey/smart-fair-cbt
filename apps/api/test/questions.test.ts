import { beforeEach, expect, test } from 'vitest';
import { addStudent, call, guru, studentLogin, teacherCookie } from './helpers.ts';
import { resetDb } from './setup.ts';

let sari: string;
let bank: number;
const soal = { topic: 'Persamaan Linear', text: 'Jika 3x + 7 = 22, nilai 2x - 1 adalah', options: ['7', '9', '11', '13'], answer: 'B' };

beforeEach(async () => {
  await resetDb();
  sari = await teacherCookie();
  bank = (await call('POST', '/api/teacher/banks', { name: 'Matematika' }, sari)).data.id;
});

const add = (body: object = soal, cookie = sari) => call('POST', `/api/teacher/banks/${bank}/questions`, body, cookie);
const list = async (b = bank, cookie = sari) => (await call('GET', `/api/teacher/banks/${b}/questions`, undefined, cookie)).data;
const budi = async () => (await call('POST', '/api/teacher/register', { ...guru, email: 'budi@smpn1.sch.id' })).cookie;

test('nama bank unik tanpa peduli huruf besar; bank berisi soal tidak bisa dihapus', async () => {
  expect((await call('POST', '/api/teacher/banks', { name: 'matematika' }, sari)).status).toBe(409);
  await add();
  expect((await call('DELETE', `/api/teacher/banks/${bank}`, undefined, sari)).status).toBe(409);
  expect((await call('GET', '/api/teacher/banks', undefined, sari)).data).toEqual([{ id: bank, name: 'Matematika', questionCount: 1 }]);
});

test('soal hanya muncul di banknya; level default Sedang', async () => {
  await add();
  const ipa = (await call('POST', '/api/teacher/banks', { name: 'IPA' }, sari)).data.id;
  expect(await list(ipa)).toEqual([]);
  expect((await list())[0]).toMatchObject({ level: 'Sedang', answer: 'B', mine: true, image: null });
  expect((await call('GET', '/api/teacher/banks/999/questions', undefined, sari)).status).toBe(404);
});

test('isian tidak valid ditolak', async () => {
  for (const bad of [
    { ...soal, topic: ' ' }, { ...soal, options: ['1', '2', '3'] }, { ...soal, options: ['1', '2', '3', ''] },
    { ...soal, options: ['1', '2', '3', '3'] }, { ...soal, answer: 'E' }, { ...soal, level: 'Susah' },
    { ...soal, image: '../../etc/passwd' },
  ]) expect((await add(bad)).status, JSON.stringify(bad)).toBe(400);
});

test('versi serupa memakai kelompok yang sama', async () => {
  const id = (await add()).data.id;
  const res = await call('POST', `/api/teacher/questions/${id}/version`, { ...soal, text: 'Versi 2' }, sari);
  expect(res.status).toBe(201);
  const rows = await list();
  expect(rows).toHaveLength(2);
  expect(rows[0].groupId).toBe(rows[1].groupId);
});

test('guru lain bisa melihat, tidak bisa mengubah; siswa ditolak', async () => {
  const id = (await add()).data.id;
  const lain = await budi();
  expect((await list(bank, lain))[0].mine).toBe(false);
  expect((await call('PATCH', `/api/teacher/questions/${id}`, soal, lain)).status).toBe(403);
  expect((await call('DELETE', `/api/teacher/questions/${id}`, undefined, lain)).status).toBe(403);
  expect((await call('POST', `/api/teacher/questions/${id}/version`, soal, lain)).status).toBe(403);
  await addStudent(sari);
  const { cookie } = await studentLogin('20240801');
  expect((await call('GET', `/api/teacher/banks/${bank}/questions`, undefined, cookie)).status).toBe(403);
});

const row = { topic: 'T', level: '', text: 'Soal A', a: 7, b: '9', c: '11', d: '13', answer: 'b', group: '' };
const imp = (rows: object[], dryRun = false) => call('POST', `/api/teacher/banks/${bank}/import`, { rows, dryRun }, sari);

test('impor: pratinjau tidak menyimpan; angka menjadi teks; hanya baris valid disimpan', async () => {
  const rows = [row, { ...row, text: 'Kunci kosong', answer: '' }, { ...row, text: 'Opsi D kosong', d: '' }];
  const preview = await imp(rows, true);
  expect(preview.data.valid).toBe(1);
  expect(preview.data.errors.map((e: any) => e.row)).toEqual([3, 4]);
  expect(await list()).toEqual([]);
  expect((await imp(rows)).data.valid).toBe(1);
  expect((await list())[0]).toMatchObject({ options: ['7', '9', '11', '13'], answer: 'B', level: 'Sedang' });
});

test('impor: Kelompok sama menjadi versi serupa; impor ulang tidak menggandakan', async () => {
  const rows = [{ ...row, group: '1' }, { ...row, text: 'Soal B', group: '1' }, { ...row, text: 'Soal C' }];
  expect((await imp(rows)).data.valid).toBe(3);
  const saved = await list();
  expect(new Set(saved.map((q: any) => q.groupId)).size).toBe(2);
  const again = await imp(rows);
  expect(again.data.valid).toBe(0);
  expect(again.data.errors).toHaveLength(3);
  expect(await list()).toHaveLength(3);
});

test('impor lebih dari 500 baris ditolak', async () => {
  expect((await imp(Array(501).fill(row))).status).toBe(400);
});

test('impor: sel berformat tanggal ditolak', async () => {
  const res = await imp([{ ...row, a: '2026-01-02T00:00:00.000Z' }]);
  expect(res.data.valid).toBe(0);
  expect(res.data.errors[0].reason).toContain('tanggal');
});

test('impor ulang setelah memperbaiki baris: tetap satu kelompok', async () => {
  const rows = [{ ...row, group: '1' }, { ...row, text: 'Soal B', group: '1', answer: '' }];
  await imp(rows);
  await imp([rows[0], { ...rows[1], answer: 'A' }]);
  expect(new Set((await list()).map((q: any) => q.groupId)).size).toBe(1);
});

test('impor: nomor baris mengikuti baris asli di Excel', async () => {
  const res = await imp([{ ...row, line: 2 }, { ...row, text: 'X', answer: '', line: 4 }], true);
  expect(res.data.errors[0].row).toBe(4);
});

test('pisahkan versi: tiap soal milik sendiri jadi nomor sendiri, milik guru lain tetap', async () => {
  const rows = (awal: string) => [1, 2, 3].map((n) => ({ topic: 'T', text: `${awal}${n}`, a: '1', b: '2', c: '3', d: '4', answer: 'A', group: awal }));
  const lain = await budi();
  await call('POST', `/api/teacher/banks/${bank}/import`, { rows: rows('sari') }, sari);
  await call('POST', `/api/teacher/banks/${bank}/import`, { rows: rows('budi') }, lain);
  const nomor = async () => new Set((await list()).map((q: any) => q.groupId)).size;
  expect(await nomor()).toBe(2);
  expect((await call('POST', `/api/teacher/banks/${bank}/ungroup`, {}, sari)).data).toEqual({ changed: 3 });
  expect(await nomor()).toBe(4);
  expect((await call('POST', `/api/teacher/banks/${bank}/ungroup`, {}, sari)).data).toEqual({ changed: 0 });
});
