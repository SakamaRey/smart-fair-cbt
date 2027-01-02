import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.ts';
import { db } from './setup.ts';

export const uploadDir = mkdtempSync(join(tmpdir(), 'cbt-'));
export const app = createApp(db, { signupCode: 'KODE-SEKOLAH', uploadDir });

export async function call(method: string, path: string, body?: unknown, cookie?: string) {
  const res = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return {
    status: res.status,
    data: (await res.json().catch(() => null)) as any,
    setCookie: res.headers.get('set-cookie') ?? '',
    cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '',
  };
}

export const guru = { name: 'Bu Sari', email: 'sari@smpn1.sch.id', password: 'sandiguru1', signupCode: 'KODE-SEKOLAH' };
export const teacherCookie = async () => (await call('POST', '/api/teacher/register', guru)).cookie;

export async function addStudent(cookie: string, nis = '20240801') {
  const list = await call('GET', '/api/teacher/classes', undefined, cookie);
  const classId = list.data[0]?.id ?? (await call('POST', '/api/teacher/classes', { name: '8A' }, cookie)).data.id;
  return (await call('POST', '/api/teacher/students', { nis, name: 'Budi', classId }, cookie)).data;
}

export const studentLogin = (password: string, deviceId = 'hp-1', nis = '20240801') =>
  call('POST', '/api/student/login', { nis, password, deviceId });
