import { Hono } from 'hono';
import { asc, count, eq, sql } from 'drizzle-orm';
import { hashPassword } from '../auth/password.ts';
import { deleteSessions } from '../auth/session.ts';
import type { Db } from '../db/client.ts';
import { classes, students } from '../db/schema.ts';
import { body, fail, id, requireTeacher, signedIn, str, type Env } from '../http.ts';

const NIS = /^\d{1,20}$/;
const MAX_IMPORT = 1000;
const UNLOCKED = { failedAttempts: 0, lockedUntil: null };

export function teacherRoutes(db: Db) {
  const app = new Hono<Env>();
  app.use('*', signedIn(db), requireTeacher);

  const classExists = async (classId: number) => {
    const [row] = await db.select().from(classes).where(eq(classes.id, classId));
    if (!row) fail(400, 'Kelas tidak ditemukan.');
  };
  const student = async (raw: string) => {
    const [row] = await db.select().from(students).where(eq(students.id, id(raw)));
    if (!row) fail(404, 'Siswa tidak ditemukan.');
    return row;
  };

  app.get('/classes', async (c) => {
    const rows = await db.select({ id: classes.id, name: classes.name, studentCount: count(students.id) })
      .from(classes).leftJoin(students, eq(students.classId, classes.id))
      .groupBy(classes.id).orderBy(asc(classes.name));
    return c.json(rows);
  });

  // "8a" dan "8A" adalah kelas yang sama.
  const named = (name: string) => sql`lower(${classes.name}) = lower(${name})`;

  app.post('/classes', async (c) => {
    const name = str((await body(c)).name, 'Nama kelas', 1, 20);
    const [row] = (await db.select().from(classes).where(named(name))).length
      ? [] : await db.insert(classes).values({ name }).onConflictDoNothing().returning();
    if (!row) fail(409, 'Kelas sudah ada.');
    return c.json(row, 201);
  });

  app.patch('/classes/:id', async (c) => {
    const classId = id(c.req.param('id'));
    const name = str((await body(c)).name, 'Nama kelas', 1, 20);
    const others = await db.select().from(classes).where(named(name));
    if (others.some((o) => o.id !== classId)) fail(409, 'Kelas sudah ada.');
    const [row] = await db.update(classes).set({ name }).where(eq(classes.id, classId)).returning();
    if (!row) fail(404, 'Kelas tidak ditemukan.');
    return c.json(row);
  });

  app.delete('/classes/:id', async (c) => {
    const classId = id(c.req.param('id'));
    const [used] = await db.select().from(students).where(eq(students.classId, classId)).limit(1);
    if (used) fail(409, 'Kelas masih berisi siswa.');
    await db.delete(classes).where(eq(classes.id, classId));
    return c.json({ ok: true });
  });

  app.get('/students', async (c) => {
    const rows = await db.select({
      id: students.id, nis: students.nis, name: students.name, classId: students.classId, className: classes.name,
      activatedAt: students.activatedAt, lockedUntil: students.lockedUntil,
    }).from(students).innerJoin(classes, eq(classes.id, students.classId)).orderBy(asc(classes.name), asc(students.name));
    return c.json(rows.map(({ activatedAt, lockedUntil, ...s }) => ({
      ...s, activated: !!activatedAt, locked: !!lockedUntil && lockedUntil > new Date(),
    })));
  });

  app.post('/students', async (c) => {
    const b = await body(c);
    const nis = str(b.nis, 'NIS', 1, 20);
    if (!NIS.test(nis)) fail(400, 'NIS harus berupa angka.');
    const name = str(b.name, 'Nama');
    const classId = id(b.classId);
    await classExists(classId);
    const [row] = await db.insert(students).values({ nis, name, classId, passwordHash: await hashPassword(nis) })
      .onConflictDoNothing().returning({ id: students.id, nis: students.nis, name: students.name, classId: students.classId });
    if (!row) fail(409, 'NIS sudah terdaftar.');
    return c.json(row, 201);
  });

  app.post('/students/import', async (c) => {
    const { rows } = await body(c);
    if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_IMPORT) fail(400, `Impor 1-${MAX_IMPORT} baris.`);

    const errors: { row: number; reason: string }[] = [];
    const seen = new Set((await db.select({ nis: students.nis }).from(students)).map((s) => s.nis));
    const valid: { row: number; nis: string; name: string; className: string }[] = [];
    rows.forEach((raw, i) => {
      const row = i + 2; // baris 1 di Excel adalah judul kolom
      const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
      const nis = text(raw?.nis), name = text(raw?.name), className = text(raw?.className);
      const reason = !NIS.test(nis) ? 'NIS harus berformat Teks di Excel dan hanya berisi angka.'
        : !name || name.length > 100 ? 'Nama kosong atau terlalu panjang.'
        : !className || className.length > 20 ? 'Kelas kosong atau terlalu panjang.'
        : seen.has(nis) ? 'NIS ganda atau sudah terdaftar.' : null;
      if (reason) errors.push({ row, reason });
      else { seen.add(nis); valid.push({ row, nis, name, className }); }
    });

    const hashed = await Promise.all(valid.map(async (v) => ({ ...v, passwordHash: await hashPassword(v.nis) })));
    let imported = 0;
    await db.transaction(async (tx) => {
      const ids = new Map((await tx.select().from(classes)).map((k) => [k.name.toLowerCase(), k.id]));
      // Dibalik supaya ejaan yang pertama muncul di file yang dipakai.
      const names = new Map(hashed.filter((v) => !ids.has(v.className.toLowerCase())).reverse().map((v) => [v.className.toLowerCase(), v.className]));
      if (names.size) {
        const added = await tx.insert(classes).values([...names.values()].map((name) => ({ name }))).returning();
        for (const k of added) ids.set(k.name.toLowerCase(), k.id);
      }
      for (const { row, nis, name, className, passwordHash } of hashed) {
        const added = await tx.insert(students).values({ nis, name, passwordHash, classId: ids.get(className.toLowerCase())! })
          .onConflictDoNothing().returning({ id: students.id });
        if (added.length) imported++;
        else errors.push({ row, reason: 'NIS sudah terdaftar.' });
      }
    });
    return c.json({ imported, errors });
  });

  app.patch('/students/:id', async (c) => {
    const s = await student(c.req.param('id'));
    const b = await body(c);
    const name = str(b.name, 'Nama');
    const classId = id(b.classId);
    await classExists(classId);
    await db.update(students).set({ name, classId }).where(eq(students.id, s.id));
    return c.json({ ok: true });
  });

  app.delete('/students/:id', async (c) => {
    const s = await student(c.req.param('id'));
    await deleteSessions(db, 'student', s.id);
    await db.delete(students).where(eq(students.id, s.id));
    return c.json({ ok: true });
  });

  app.post('/students/:id/reset-password', async (c) => {
    const s = await student(c.req.param('id'));
    await db.update(students)
      .set({ ...UNLOCKED, passwordHash: await hashPassword(s.nis), mustChangePassword: true, activatedAt: null })
      .where(eq(students.id, s.id));
    await deleteSessions(db, 'student', s.id);
    return c.json({ ok: true });
  });

  app.post('/students/:id/reset-session', async (c) => {
    const s = await student(c.req.param('id'));
    await db.update(students).set(UNLOCKED).where(eq(students.id, s.id));
    await deleteSessions(db, 'student', s.id);
    return c.json({ ok: true });
  });

  return app;
}
