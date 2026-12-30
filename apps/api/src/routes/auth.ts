import { Hono } from 'hono';
import { deleteCookie, getCookie } from 'hono/cookie';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { hashPassword, verifyPassword } from '../auth/password.ts';
import { createSession, deleteSession, deleteSessions, readSession } from '../auth/session.ts';
import type { Db } from '../db/client.ts';
import { authSessions, classes, examParticipants, exams, students, teachers } from '../db/schema.ts';
import { throttle } from '../throttle.ts';
import { body, fail, requireStudent, setSessionCookie, signedIn, str, type Config, type Env } from '../http.ts';

const LOCK_AFTER = 5;
const LOCK_MINUTES = 5;
const LOCKED = `Akun dikunci ${LOCK_MINUTES} menit. Tunggu atau minta guru membuka kunci.`;

export function authRoutes(db: Db, config: Config) {
  const app = new Hono<Env>();
  const ua = (v: string | undefined) => (v ?? '').slice(0, 300);

  const limit = throttle();

  app.post('/teacher/register', limit, async (c) => {
    const b = await body(c);
    if (!config.signupCode || b.signupCode !== config.signupCode) fail(403, 'Kode sekolah salah.');
    const name = str(b.name, 'Nama');
    const email = str(b.email, 'Email', 3, 200).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(400, 'Email tidak valid.');
    const passwordHash = await hashPassword(str(b.password, 'Kata sandi', 8));
    const [t] = await db.insert(teachers).values({ name, email, passwordHash }).onConflictDoNothing().returning();
    if (!t) fail(409, 'Email sudah terdaftar.');
    const token = await createSession(db, { role: 'teacher', userId: t.id, deviceId: 'web', userAgent: ua(c.req.header('user-agent')) });
    setSessionCookie(c, token, config);
    return c.json({ name }, 201);
  });

  app.post('/teacher/login', limit, async (c) => {
    const b = await body(c);
    const email = str(b.email, 'Email', 3, 200).toLowerCase();
    const password = str(b.password, 'Kata sandi');
    const [t] = await db.select().from(teachers).where(eq(teachers.email, email));
    if (!t || !(await verifyPassword(password, t.passwordHash))) fail(401, 'Email atau kata sandi salah.');
    const token = await createSession(db, { role: 'teacher', userId: t.id, deviceId: 'web', userAgent: ua(c.req.header('user-agent')) });
    setSessionCookie(c, token, config);
    return c.json({ name: t.name });
  });

  app.post('/student/login', async (c) => {
    const b = await body(c);
    const nis = str(b.nis, 'NIS', 1, 20);
    const password = str(b.password, 'Kata sandi');
    const deviceId = str(b.deviceId, 'ID perangkat');

    // Transaksi + kunci baris: percobaan bersamaan diproses bergantian.
    // Kegagalan dikembalikan (bukan dilempar) supaya hitungan salah tetap tersimpan.
    const result = await db.transaction(async (tx) => {
      const [s] = await tx.select().from(students).where(eq(students.nis, nis)).for('update');
      const wrong = { status: 401, message: 'NIS atau kata sandi salah.' } as const;
      if (!s) return wrong;
      if (s.lockedUntil && s.lockedUntil > new Date()) return { status: 423, message: LOCKED } as const;
      const save = (set: Partial<typeof students.$inferInsert>) => tx.update(students).set(set).where(eq(students.id, s.id));

      if (!(await verifyPassword(password, s.passwordHash))) {
        const attempts = s.failedAttempts + 1;
        const lock = attempts >= LOCK_AFTER;
        await save({ failedAttempts: lock ? 0 : attempts, lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null });
        return lock ? ({ status: 423, message: LOCKED } as const) : wrong;
      }
      await save({ failedAttempts: 0, lockedUntil: null });

      const existing = await tx.select().from(authSessions)
        .where(and(eq(authSessions.role, 'student'), eq(authSessions.userId, s.id)));
      if (existing.some((row) => row.deviceId !== deviceId && row.expiresAt > new Date())) {
        return { status: 409, message: 'Akun sedang aktif di perangkat lain. Minta guru mereset sesi.' } as const;
      }
      await deleteSessions(tx, 'student', s.id);
      const token = await createSession(tx, { role: 'student', userId: s.id, deviceId, userAgent: ua(c.req.header('user-agent')) });
      return { token, mustChangePassword: s.mustChangePassword };
    });

    if (!('token' in result)) fail(result.status, result.message);
    setSessionCookie(c, result.token!, config);
    return c.json({ mustChangePassword: result.mustChangePassword });
  });

  app.post('/student/change-password', signedIn(db), async (c) => {
    const session = c.get('session');
    if (session.role !== 'student') fail(403, 'Anda tidak punya akses.');
    const [s] = await db.select().from(students).where(eq(students.id, session.userId));
    if (!s?.mustChangePassword) fail(403, 'Kata sandi sudah diganti. Minta guru mereset bila lupa.');
    const password = str((await body(c)).newPassword, 'Kata sandi', 6);
    if (password === s.nis) fail(400, 'Kata sandi tidak boleh sama dengan NIS.');
    await db.update(students)
      .set({ passwordHash: await hashPassword(password), mustChangePassword: false, activatedAt: new Date() })
      .where(eq(students.id, s.id));
    return c.json({ ok: true });
  });

  app.get('/student/profile', signedIn(db), requireStudent(db), async (c) => {
    const [row] = await db.select({ name: students.name, nis: students.nis, className: classes.name })
      .from(students).innerJoin(classes, eq(classes.id, students.classId))
      .where(eq(students.id, c.get('session').userId));
    return c.json(row);
  });

  app.get('/me', signedIn(db), async (c) => {
    const { role, userId } = c.get('session');
    if (role === 'teacher') {
      const [t] = await db.select().from(teachers).where(eq(teachers.id, userId));
      return c.json({ role, name: t.name });
    }
    const [s] = await db.select().from(students).where(eq(students.id, userId));
    return c.json({ role, name: s.name, mustChangePassword: s.mustChangePassword });
  });

  app.post('/logout', async (c) => {
    const token = getCookie(c, 'sid');
    const session = token ? await readSession(db, token) : null;
    if (session?.role === 'student') {
      const [busy] = await db.select({ id: exams.id }).from(examParticipants)
        .innerJoin(exams, eq(exams.id, examParticipants.examId))
        .where(and(eq(examParticipants.studentId, session.userId), eq(exams.status, 'running'), gt(exams.endsAt, new Date()), isNull(examParticipants.submittedAt)));
      if (busy) fail(409, 'Ujian sedang berlangsung. Untuk pindah perangkat, minta pengawas mereset sesimu.');
    }
    if (token) await deleteSession(db, token);
    deleteCookie(c, 'sid', { path: '/' });
    return c.json({ ok: true });
  });

  return app;
}
