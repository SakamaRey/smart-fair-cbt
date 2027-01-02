import { randomUUID } from 'node:crypto';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { Hono } from 'hono';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import type { Conn } from '../auth/session.ts';
import type { Db } from '../db/client.ts';
import { banks, questions } from '../db/schema.ts';
import { body, fail, id, requireTeacher, signedIn, str, type Config, type Env } from '../http.ts';
import { IMAGE_NAME } from '../images.ts';

const LEVELS = ['Mudah', 'Sedang', 'Sulit'] as const;
const ANSWERS = ['A', 'B', 'C', 'D'] as const;
const MAX_IMPORT = 500;
// Sel tanggal Excel (mis. "1/2" yang berubah jadi 2 Januari) tiba dalam bentuk ini.
const EXCEL_DATE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

/** Satu aturan untuk form web dan impor Excel. */
function parse(b: Record<string, unknown>) {
  const topic = str(b.topic, 'Topik');
  const level = (b.level ? LEVELS.find((l) => typeof b.level === 'string' && l.toLowerCase() === b.level.trim().toLowerCase()) : 'Sedang')
    ?? fail(400, 'Level harus Mudah, Sedang, atau Sulit.');
  const text = str(b.text, 'Pertanyaan', 1, 2000);
  const raw = Array.isArray(b.options) && b.options.length === 4 ? b.options : fail(400, 'Harus ada opsi A, B, C, dan D.');
  const options = raw.map((o, i) => str(o, `Opsi ${ANSWERS[i]}`, 1, 500));
  if (new Set(options).size !== 4) fail(400, 'Ada opsi yang kembar.');
  const answer = ANSWERS.find((a) => typeof b.answer === 'string' && a === b.answer.trim().toUpperCase()) ?? fail(400, 'Pilih kunci jawaban A-D.');
  return { topic, level, text, options, answer };
}

const signature = (q: { text: string; options: string[] }) => JSON.stringify([q.text, ...q.options]);

export function questionRoutes(db: Db, config: Config) {
  const app = new Hono<Env>();

  const bank = async (raw: string) => {
    const [row] = await db.select().from(banks).where(eq(banks.id, id(raw)));
    if (!row) fail(404, 'Bank soal tidak ditemukan.');
    return row;
  };
  const owned = async (raw: string, teacherId: number) => {
    const [row] = await db.select().from(questions).where(eq(questions.id, id(raw)));
    if (!row) fail(404, 'Soal tidak ditemukan.');
    if (row.createdBy !== teacherId) fail(403, 'Hanya pembuat soal yang bisa mengubahnya.');
    return row;
  };
  const imageOf = async (value: unknown) => {
    if (!value) return null;
    if (typeof value !== 'string' || !IMAGE_NAME.test(value)) fail(400, 'Gambar tidak valid.');
    await access(join(config.uploadDir, value)).catch(() => fail(400, 'Gambar tidak ditemukan, unggah ulang.'));
    return value;
  };
  // Cek nama lalu simpan dalam satu giliran, supaya dua permintaan bersamaan tidak sama-sama lolos.
  const saveBank = <T>(value: unknown, except: number, save: (tx: Conn, name: string) => Promise<T>) => {
    const name = str(value, 'Nama mata pelajaran', 1, 50);
    return db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('banks'))`);
      const [same] = await tx.select().from(banks).where(sql`lower(${banks.name}) = lower(${name})`);
      if (same && same.id !== except) fail(409, 'Bank soal mata pelajaran ini sudah ada.');
      return save(tx, name);
    });
  };

  const guard = [signedIn(db), requireTeacher] as const;

  app.get('/banks', ...guard, async (c) => c.json(
    await db.select({ id: banks.id, name: banks.name, questionCount: count(questions.id) })
      .from(banks).leftJoin(questions, eq(questions.bankId, banks.id)).groupBy(banks.id).orderBy(asc(banks.name))));

  app.post('/banks', ...guard, async (c) => {
    const [row] = await saveBank((await body(c)).name, 0, (tx, name) => tx.insert(banks).values({ name }).returning());
    return c.json(row, 201);
  });

  app.patch('/banks/:bankId', ...guard, async (c) => {
    const current = await bank(c.req.param('bankId'));
    await saveBank((await body(c)).name, current.id, (tx, name) => tx.update(banks).set({ name }).where(eq(banks.id, current.id)));
    return c.json({ ok: true });
  });

  app.delete('/banks/:bankId', ...guard, async (c) => {
    const { id: bankId } = await bank(c.req.param('bankId'));
    const [used] = await db.select().from(questions).where(eq(questions.bankId, bankId)).limit(1);
    if (used) fail(409, 'Bank soal masih berisi soal.');
    await db.delete(banks).where(eq(banks.id, bankId));
    return c.json({ ok: true });
  });

  app.get('/banks/:bankId/questions', ...guard, async (c) => {
    const { id: bankId } = await bank(c.req.param('bankId'));
    const rows = await db.select().from(questions).where(eq(questions.bankId, bankId)).orderBy(asc(questions.id));
    return c.json(rows.map(({ createdBy, ...q }) => ({ ...q, mine: createdBy === c.get('session').userId })));
  });

  app.post('/banks/:bankId/questions', ...guard, async (c) => {
    const { id: bankId } = await bank(c.req.param('bankId'));
    const b = await body(c);
    const values = { ...parse(b), image: await imageOf(b.image), bankId, createdBy: c.get('session').userId };
    const [row] = await db.insert(questions).values(values).returning({ id: questions.id });
    return c.json(row, 201);
  });

  app.patch('/questions/:id', ...guard, async (c) => {
    const current = await owned(c.req.param('id'), c.get('session').userId);
    const b = await body(c);
    await db.update(questions).set({ ...parse(b), image: await imageOf(b.image), updatedAt: new Date() })
      .where(eq(questions.id, current.id));
    return c.json({ ok: true });
  });

  app.delete('/questions/:id', ...guard, async (c) => {
    const current = await owned(c.req.param('id'), c.get('session').userId);
    await db.delete(questions).where(eq(questions.id, current.id));
    return c.json({ ok: true });
  });

  app.post('/questions/:id/version', ...guard, async (c) => {
    const { bankId, groupId, createdBy } = await owned(c.req.param('id'), c.get('session').userId);
    const b = await body(c);
    const [row] = await db.insert(questions)
      .values({ ...parse(b), image: await imageOf(b.image), bankId, groupId, createdBy }).returning({ id: questions.id });
    return c.json(row, 201);
  });

  // Membatalkan penggabungan versi (mis. kolom Kelompok terisi nama bab). Hanya soal milik sendiri.
  app.post('/banks/:bankId/ungroup', ...guard, async (c) => {
    const { id: bankId } = await bank(c.req.param('bankId'));
    const changed = await db.update(questions).set({ groupId: sql`gen_random_uuid()` })
      .where(and(eq(questions.bankId, bankId), eq(questions.createdBy, c.get('session').userId),
        sql`${questions.groupId} in (select group_id from questions where bank_id = ${bankId} group by group_id having count(*) > 1)`))
      .returning({ id: questions.id });
    return c.json({ changed: changed.length });
  });

  app.post('/banks/:bankId/import', ...guard, async (c) => {
    const { id: bankId } = await bank(c.req.param('bankId'));
    const { rows, dryRun } = await body(c);
    if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_IMPORT) fail(400, `Impor 1-${MAX_IMPORT} baris.`);

    const existing = await db.select().from(questions).where(eq(questions.bankId, bankId));
    const teacherId = c.get('session').userId;
    // Soal guru lain tetap dihitung "sudah ada", tetapi kelompoknya tidak boleh dipakai.
    const mine = new Map(existing.filter((q) => q.createdBy === teacherId).map((q) => [signature(q), q.groupId]));
    const seen = new Set(existing.map(signature));
    const groups = new Map<string, string>();
    const errors: { row: number; reason: string }[] = [];
    const valid: (typeof questions.$inferInsert)[] = [];
    const cell = (v: unknown) => (typeof v === 'number' ? String(v) : v);

    const text = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
    const fields = (raw: any) => ({
      topic: cell(raw?.topic), level: raw?.level, text: cell(raw?.text),
      options: [raw?.a, raw?.b, raw?.c, raw?.d].map(cell), answer: raw?.answer,
    });
    // Putaran pertama: baris yang sudah pernah diimpor menentukan kelompok labelnya,
    // di mana pun posisinya dalam file.
    for (const raw of rows) {
      const label = text(raw?.group);
      if (!label) continue;
      try {
        const group = mine.get(signature(parse(fields(raw))));
        if (group) groups.set(label, group);
      } catch { /* dilaporkan di putaran kedua */ }
    }

    rows.forEach((raw, i) => {
      const label = text(raw?.group);
      try {
        if (Object.values(raw ?? {}).some((v) => typeof v === 'string' && EXCEL_DATE.test(v)))
          fail(400, 'Ada sel berformat tanggal. Ubah format sel menjadi Teks.');
        const q = parse(fields(raw));
        if (seen.has(signature(q))) fail(409, 'Soal yang sama sudah ada.');
        const groupId = (label && groups.get(label)) || randomUUID();
        seen.add(signature(q));
        if (label) groups.set(label, groupId);
        valid.push({ ...q, bankId, groupId, createdBy: teacherId });
      } catch (err) {
        errors.push({ row: Number.isInteger(raw?.line) ? raw.line : i + 2, reason: (err as Error).message });
      }
    });

    if (dryRun !== true && valid.length) await db.insert(questions).values(valid);
    return c.json({ valid: valid.length, errors });
  });

  return app;
}
