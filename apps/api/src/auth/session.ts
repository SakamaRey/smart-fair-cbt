import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { authSessions } from '../db/schema.ts';

export const SESSION_HOURS = 12;
export type Role = 'teacher' | 'student';
export type Session = typeof authSessions.$inferSelect;
export type Conn = Pick<Db, 'select' | 'insert' | 'delete' | 'update'>;

const sha = (token: string) => createHash('sha256').update(token).digest('hex');

export async function createSession(db: Conn, who: { role: Role; userId: number; deviceId: string; userAgent: string }) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600_000);
  await db.insert(authSessions).values({ ...who, tokenHash: sha(token), expiresAt });
  return token;
}

export async function readSession(db: Conn, token: string, now = new Date()): Promise<Session | null> {
  const [row] = await db.select().from(authSessions)
    .where(and(eq(authSessions.tokenHash, sha(token)), gt(authSessions.expiresAt, now)));
  return row ?? null;
}

export async function deleteSessions(db: Conn, role: Role, userId: number) {
  await db.delete(authSessions).where(and(eq(authSessions.role, role), eq(authSessions.userId, userId)));
}

export async function deleteSession(db: Conn, token: string) {
  await db.delete(authSessions).where(eq(authSessions.tokenHash, sha(token)));
}
