import { beforeEach, expect, test } from 'vitest';
import { addStudent, call, studentLogin, teacherCookie } from './helpers.ts';
import { resetDb } from './setup.ts';

let guru: string;
beforeEach(async () => { await resetDb(); guru = await teacherCookie(); });

const list = async () => (await call('GET', '/api/teacher/students', undefined, guru)).data;

test('siswa baru belum aktivasi dan sandinya = NIS', async () => {
  await addStudent(guru, '0012345');
  expect((await list())[0]).toMatchObject({ nis: '0012345', activated: false, locked: false });
  const res = await studentLogin('0012345', 'hp-1', '0012345');
  expect(res.data).toEqual({ mustChangePassword: true });
});

test('impor: NIS teks utuh, ganda dilaporkan per baris, data lama tidak tertimpa', async () => {
  await addStudent(guru, '111');
  const res = await call('POST', '/api/teacher/students/import', { rows: [
    { nis: '0012345', name: 'Ani', className: '8B' },
    { nis: '111', name: 'Penimpa', className: '8A' },
    { nis: '0012345', name: 'Ani lagi', className: '8B' },
    { nis: 'abc', name: 'X', className: '8A' },
    { nis: 222, name: 'Angka', className: '8A' },
  ] }, guru);
  expect(res.data.imported).toBe(1);
  expect(res.data.errors.map((e: any) => e.row)).toEqual([3, 4, 5, 6]);
  const all = await list();
  expect(all.map((s: any) => s.nis).sort()).toEqual(['0012345', '111']);
  expect(all.find((s: any) => s.nis === '111').name).toBe('Budi');
});

test('NIS ganda lewat tambah manual 409', async () => {
  const s = await addStudent(guru);
  const res = await call('POST', '/api/teacher/students', { nis: '20240801', name: 'B', classId: s.classId }, guru);
  expect(res.status).toBe(409);
});

test('reset sandi: kembali ke NIS, sesi dihapus, kunci dibuka', async () => {
  const s = await addStudent(guru);
  const { cookie } = await studentLogin('20240801');
  await call('POST', '/api/student/change-password', { newPassword: 'sandibaru' }, cookie);
  for (let i = 0; i < 5; i++) await studentLogin('salah');
  expect((await call('POST', `/api/teacher/students/${s.id}/reset-password`, {}, guru)).status).toBe(200);
  expect((await call('GET', '/api/me', undefined, cookie)).status).toBe(401);
  expect((await studentLogin('20240801', 'hp-2')).data).toEqual({ mustChangePassword: true });
});

test('reset sesi mengizinkan perangkat baru tanpa mengubah sandi', async () => {
  const s = await addStudent(guru);
  await studentLogin('20240801');
  await call('POST', `/api/teacher/students/${s.id}/reset-session`, {}, guru);
  expect((await studentLogin('20240801', 'hp-2')).status).toBe(200);
});

test('kelas berisi siswa tidak bisa dihapus', async () => {
  const s = await addStudent(guru);
  expect((await call('DELETE', `/api/teacher/classes/${s.classId}`, undefined, guru)).status).toBe(409);
  await call('DELETE', `/api/teacher/students/${s.id}`, undefined, guru);
  expect((await call('DELETE', `/api/teacher/classes/${s.classId}`, undefined, guru)).status).toBe(200);
});

test('siswa dan tamu tidak bisa memakai API guru', async () => {
  await addStudent(guru);
  const { cookie } = await studentLogin('20240801');
  expect((await call('GET', '/api/teacher/students', undefined, cookie)).status).toBe(403);
  expect((await call('GET', '/api/teacher/students')).status).toBe(401);
});
