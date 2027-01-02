import type { Context, MiddlewareHandler } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import { eq } from 'drizzle-orm';
import { readSession, SESSION_HOURS, type Role, type Session } from './auth/session.ts';
import type { Db } from './db/client.ts';
import { students } from './db/schema.ts';

export type Env = { Variables: { session: Session } };
export type Config = { signupCode: string; uploadDir: string; cookieSecure?: boolean };

export function fail(status: 400 | 401 | 403 | 404 | 409 | 413 | 423 | 429, message: string): never {
  throw new HTTPException(status, { message });
}

// Postgres menolak karakter nol dan surrogate yatim; bereskan sekali di pintu masuk.
function clean(_key: string, value: unknown) {
  if (typeof value !== 'string') return value;
  if (value.includes('\u0000')) throw new Error('karakter tidak valid');
  return value.toWellFormed();
}

/** Body harus JSON berbentuk objek. Mewajibkan JSON juga mencegah form lintas situs. */
export async function body(c: Context): Promise<Record<string, unknown>> {
  const json = c.req.header('content-type')?.startsWith('application/json')
    ? await c.req.text().then((t) => JSON.parse(t, clean)).catch(() => null) : null;
  if (!json || typeof json !== 'object' || Array.isArray(json)) fail(400, 'Data tidak valid.');
  return json as Record<string, unknown>;
}

export function str(value: unknown, label: string, min = 1, max = 100): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length < min || text.length > max) fail(400, `${label} harus ${min}-${max} karakter.`);
  return text;
}

export function id(value: unknown): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 2147483647) fail(404, 'Data tidak ditemukan.');
  return n;
}

export const setSessionCookie = (c: Context, token: string, config: Config) =>
  setCookie(c, 'sid', token, { httpOnly: true, sameSite: 'Lax', path: '/', maxAge: SESSION_HOURS * 3600, secure: config.cookieSecure });

export const signedIn = (db: Db): MiddlewareHandler<Env> => async (c, next) => {
  const token = getCookie(c, 'sid');
  const session = token ? await readSession(db, token) : null;
  if (!session) fail(401, 'Silakan masuk terlebih dahulu.');
  c.set('session', session);
  await next();
};

const hasRole = (c: Context<Env>, role: Role) => {
  if (c.get('session').role !== role) fail(403, 'Anda tidak punya akses.');
};

export const requireTeacher: MiddlewareHandler<Env> = async (c, next) => {
  hasRole(c, 'teacher');
  await next();
};

export const requireStudent = (db: Db): MiddlewareHandler<Env> => async (c, next) => {
  hasRole(c, 'student');
  const [s] = await db.select().from(students).where(eq(students.id, c.get('session').userId));
  if (!s) fail(401, 'Akun tidak ditemukan.');
  if (s.mustChangePassword) fail(403, 'Ganti kata sandi terlebih dahulu.');
  await next();
};
