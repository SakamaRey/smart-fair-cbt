import { buildReport } from '../report.ts';
import { assess, deviceName } from '../integrity.ts';
import { createCipheriv, randomBytes, randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Hono } from 'hono';
import { and, asc, count, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { banks, classes, examClasses, examParticipants, examQuestions, exams, questions, students, type Paper } from '../db/schema.ts';
import { body, fail, id, requireStudent, requireTeacher, signedIn, str, type Config, type Env } from '../http.ts';

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // tanpa 0/O, 1/I/L
const MAX_QUESTIONS = 100;
const LATE_MINUTES = 10; // jaringan putus: kiriman masih diterima sesudah ujian berakhir
const EXTRA_MINUTES = 15; // izin susulan dari guru
const MAX_EVENTS = 500;
const ONLINE_MS = 15_000;
type Exam = typeof exams.$inferSelect;

/** "Berlangsung" berakhir sendiri saat waktunya habis; jam server yang dipakai. */
export const statusOf = (e: Exam, now = new Date()) =>
  e.status === 'running' && e.endsAt! <= now ? ('ended' as const) : e.status;

type Participant = typeof examParticipants.$inferSelect;
type Key = { id: number; answer: string };

/** Jawaban disimpan sebagai posisi di kertas siswa; petakan balik ke opsi asli lewat `order`. */
function grade(p: Participant, keys: Key[]) {
  const answer = new Map(keys.map((k) => [k.id, 'ABCD'.indexOf(k.answer)]));
  const correct = p.paper.filter(({ q, order }) => {
    const c = p.answers[q]?.c;
    return c != null && order[c] === answer.get(q);
  }).length;
  return { value: Math.round((correct / p.paper.length) * 100), correct, total: p.paper.length };
}

const keysOf = (db: Db, examId: number) =>
  db.select({ id: examQuestions.id, answer: examQuestions.answer }).from(examQuestions).where(eq(examQuestions.examId, examId));

function shuffle<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function examRoutes(db: Db, config: Config) {
  const app = new Hono<Env>();
  // Satu kelas mengunduh bersamaan: tiap gambar cukup dibaca dan dikodekan sekali.
  // Nama file acak dan isinya tidak pernah berubah, jadi aman disimpan.
  const images = new Map<string, Promise<string | null>>();
  const dataUrl = (name: string) => {
    let url = images.get(name);
    if (!url) {
      url = readFile(join(config.uploadDir, name)).then((f) => `data:image/webp;base64,${f.toString('base64')}`,
        () => { images.delete(name); return null; }); // gagal baca jangan disimpan
      images.set(name, url);
      if (images.size > 500) images.delete(images.keys().next().value!);
    }
    return url;
  };
  const teacher = [signedIn(db), requireTeacher] as const;
  const student = [signedIn(db), requireStudent(db)] as const;

  const find = async (raw: string) => {
    const [row] = await db.select().from(exams).where(eq(exams.id, id(raw)));
    if (!row) fail(404, 'Sesi tidak ditemukan.');
    return row;
  };

  const summary = async (e: Exam, teacherId: number) => {
    const cls = await db.select({ name: classes.name }).from(examClasses)
      .innerJoin(classes, eq(classes.id, examClasses.classId)).where(eq(examClasses.examId, e.id)).orderBy(asc(classes.name));
    const groups = await db.selectDistinct({ g: examQuestions.groupId }).from(examQuestions).where(eq(examQuestions.examId, e.id));
    const [{ joined }] = await db.select({ joined: count() }).from(examParticipants).where(eq(examParticipants.examId, e.id));
    const [{ ready }] = await db.select({ ready: count() }).from(examParticipants)
      .where(and(eq(examParticipants.examId, e.id), isNotNull(examParticipants.readyAt)));
    return {
      id: e.id, name: e.name, bankName: e.bankName, durationMin: e.durationMin, graceSec: e.graceSec, started: !!e.startedAt, code: e.code, status: statusOf(e),
      endsAt: e.endsAt, serverNow: new Date(), classNames: cls.map((c) => c.name), questionCount: groups.length, joined, ready,
      mine: e.createdBy === teacherId,
    };
  };

  app.get('/teacher/exams', ...teacher, async (c) => {
    const rows = await db.select().from(exams).orderBy(desc(exams.id));
    return c.json(await Promise.all(rows.map((e) => summary(e, c.get('session').userId))));
  });

  app.post('/teacher/exams', ...teacher, async (c) => {
    const b = await body(c);
    const name = str(b.name, 'Nama ujian');
    const durationMin = Number(b.durationMin);
    if (!Number.isInteger(durationMin) || durationMin < 5 || durationMin > 240) fail(400, 'Durasi harus 5-240 menit.');
    const graceSec = b.graceSec === undefined ? 10 : Number(b.graceSec);
    if (!Number.isInteger(graceSec) || graceSec < 5 || graceSec > 60) fail(400, 'Jeda toleransi harus 5-60 detik.');
    const [bank] = await db.select().from(banks).where(eq(banks.id, id(b.bankId)));
    if (!bank) fail(400, 'Bank soal tidak ditemukan.');
    const classIds = [...new Set((Array.isArray(b.classIds) ? b.classIds : []).map(Number))];
    const found = classIds.length && classIds.every((n) => Number.isInteger(n) && n > 0 && n <= 2147483647)
      ? await db.select().from(classes).where(inArray(classes.id, classIds)) : [];
    if (!classIds.length || found.length !== classIds.length) fail(400, 'Pilih minimal satu kelas.');

    const pool = await db.select().from(questions).where(eq(questions.bankId, bank.id));
    let chosen: string[] = [];
    if (Array.isArray(b.random)) {
      for (const rule of b.random as { topic?: unknown; count?: unknown }[]) {
        const topic = str(rule?.topic, 'Topik');
        const groups = [...new Set(pool.filter((q) => q.topic === topic).map((q) => q.groupId))].filter((g) => !chosen.includes(g));
        const n = Number(rule?.count);
        if (!Number.isInteger(n) || n < 1 || n > groups.length) fail(400, `Jumlah soal topik "${topic}" harus 1-${groups.length}.`);
        chosen.push(...shuffle(groups).slice(0, n));
      }
    } else if (Array.isArray(b.groupIds)) {
      chosen = [...new Set(b.groupIds as string[])];
      if (chosen.some((g) => !pool.some((q) => q.groupId === g))) fail(400, 'Ada soal yang tidak ditemukan. Muat ulang halaman.');
    }
    if (!chosen.length || chosen.length > MAX_QUESTIONS) fail(400, `Pilih 1-${MAX_QUESTIONS} soal.`);

    const created = await db.transaction(async (tx) => {
      let exam: Exam | undefined;
      while (!exam) {
        const code = Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
        [exam] = await tx.insert(exams).values({
          name, bankName: bank.name, durationMin, code, showScore: b.showScore !== false, graceSec, packageKey: randomBytes(32).toString('base64'), createdBy: c.get('session').userId,
        }).onConflictDoNothing().returning();
      }
      const examId = exam.id;
      await tx.insert(examClasses).values(classIds.map((classId) => ({ examId, classId })));
      await tx.insert(examQuestions).values(pool.filter((q) => chosen.includes(q.groupId)).map((q) => ({
        examId, groupId: q.groupId, topic: q.topic, level: q.level, text: q.text, options: q.options, answer: q.answer, image: q.image,
      })));
      return exam;
    });
    return c.json({ id: created.id }, 201);
  });

  app.get('/teacher/exams/:id', ...teacher, async (c) => {
    const exam = await find(c.req.param('id'));
    const rows = await db.select().from(examParticipants).where(eq(examParticipants.examId, exam.id))
      .orderBy(asc(examParticipants.className), asc(examParticipants.name));
    const keys = await keysOf(db, exam.id);
    const isMine = exam.createdBy === c.get('session').userId;
    const participants = rows.map((p) => ({
      id: p.id, nis: p.nis, name: p.name, className: p.className,
      answered: Object.values(p.answers).filter((x) => x.c !== null).length,
      submitted: !!p.submittedAt,
      online: !!p.lastSeenAt && Date.now() - +p.lastSeenAt < ONLINE_MS,
      device: p.device,
      ...(isMine && exam.startedAt ? {
        ...grade(p, keys), events: p.events, integrity: assess(p.events, exam.graceSec, p.reviewedAt),
      } : {}),
    }));
    const [{ invited }] = await db.select({ invited: count() }).from(students)
      .innerJoin(examClasses, and(eq(examClasses.classId, students.classId), eq(examClasses.examId, exam.id)));
    return c.json({ ...(await summary(exam, c.get('session').userId)), participants, invited });
  });

  const own = async (raw: string, teacherId: number) => {
    const exam = await find(raw);
    if (exam.createdBy !== teacherId) fail(403, 'Hanya pembuat sesi yang bisa mengaturnya.');
    return exam;
  };
  const transitions = { open: ['draft'], start: ['open'], cancel: ['open'], end: ['running'] } as const;
  for (const [action, from] of Object.entries(transitions)) {
    app.post(`/teacher/exams/:id/${action}`, ...teacher, async (c) => {
      const exam = await own(c.req.param('id')!, c.get('session').userId);
      const now = new Date();
      // Diperiksa sebelum menulis: "Akhiri" yang terlambat tidak boleh menggeser waktu selesai.
      if (statusOf(exam, now) === 'ended') fail(409, 'Status sesi sudah berubah. Muat ulang halaman.');
      const invited = action === 'start' ? await db.select({ id: students.id, className: classes.name }).from(students)
        .innerJoin(classes, eq(classes.id, students.classId))
        .innerJoin(examClasses, and(eq(examClasses.classId, students.classId), eq(examClasses.examId, exam.id))) : [];
      const set = action === 'open' ? { status: 'open' as const }
        : action === 'start' ? { status: 'running' as const, startedAt: now, endsAt: new Date(+now + exam.durationMin * 60_000), invited }
        : { status: 'ended' as const, endsAt: now };
      // Syarat status ikut di UPDATE: klik ganda tidak memulai ulang hitungan waktu.
      const changed = await db.update(exams).set(set)
        .where(and(eq(exams.id, exam.id), inArray(exams.status, [...from]))).returning({ id: exams.id });
      if (!changed.length) fail(409, 'Status sesi sudah berubah. Muat ulang halaman.');
      return c.json({ ok: true });
    });
  }

  app.post('/teacher/exams/:id/participants/:pid/late', ...teacher, async (c) => {
    const exam = await own(c.req.param('id'), c.get('session').userId);
    if (!exam.startedAt) fail(409, 'Ujian belum dimulai.');
    const changed = await db.update(examParticipants).set({ lateUntil: new Date(Date.now() + EXTRA_MINUTES * 60_000) })
      .where(and(eq(examParticipants.id, id(c.req.param('pid'))), eq(examParticipants.examId, exam.id)))
      .returning({ id: examParticipants.id });
    if (!changed.length) fail(404, 'Peserta tidak ditemukan.');
    return c.json({ ok: true });
  });

  app.get('/teacher/exams/:id/report', ...teacher, async (c) => {
    const exam = await own(c.req.param('id'), c.get('session').userId);
    if (!exam.startedAt || statusOf(exam) !== 'ended') fail(409, 'Laporan tersedia setelah ujian berakhir.');
    const kkm = Number(c.req.query('kkm') ?? 75);
    if (!Number.isInteger(kkm) || kkm < 1 || kkm > 100) fail(400, 'KKM harus 1-100.');
    const all = await db.select().from(examParticipants).where(eq(examParticipants.examId, exam.id))
      .orderBy(asc(examParticipants.name));
    const className = c.req.query('class');
    const questions = await db.select().from(examQuestions).where(eq(examQuestions.examId, exam.id))
      .orderBy(asc(examQuestions.topic), asc(examQuestions.id));
    // Sesi lama (sebelum daftar disimpan) memakai daftar kelas saat ini.
    const invited = exam.invited ?? await db.select({ id: students.id, className: classes.name }).from(students)
      .innerJoin(classes, eq(classes.id, students.classId))
      .innerJoin(examClasses, and(eq(examClasses.classId, students.classId), eq(examClasses.examId, exam.id)));
    const shown = className ? all.filter((p) => p.className === className) : all;
    const report = buildReport(questions, shown, kkm);
    // Yang tidak pernah masuk juga tidak mengerjakan.
    const joined = new Set(all.map((p) => p.studentId));
    report.summary.absent += invited.filter((s) => !joined.has(s.id) && (!className || s.className === className)).length;
    return c.json({
      name: exam.name, bankName: exam.bankName, date: exam.startedAt, kkm,
      classNames: [...new Set([...all, ...invited].map((p) => p.className))].sort(),
      ...report,
      summary: { ...report.summary, unsubmitted: shown.filter((p) => !p.submittedAt).length },
    });
  });

  for (const [action, column] of [['safe', 'reviewedAt'], ['warn', 'warnedAt']] as const) {
    app.post(`/teacher/exams/:id/participants/:pid/${action}`, ...teacher, async (c) => {
      const exam = await own(c.req.param('id')!, c.get('session').userId);
      const changed = await db.update(examParticipants).set({ [column]: new Date() })
        .where(and(eq(examParticipants.id, id(c.req.param('pid')!)), eq(examParticipants.examId, exam.id)))
        .returning({ id: examParticipants.id });
      if (!changed.length) fail(404, 'Peserta tidak ditemukan.');
      return c.json({ ok: true });
    });
  }

  app.delete('/teacher/exams/:id', ...teacher, async (c) => {
    const exam = await own(c.req.param('id'), c.get('session').userId);
    if (exam.status !== 'draft') fail(409, 'Hanya sesi draf yang bisa dihapus.');
    await db.delete(exams).where(eq(exams.id, exam.id));
    return c.json({ ok: true });
  });

  // ---- Siswa ----

  app.post('/student/exams/join', ...student, async (c) => {
    const code = str((await body(c)).code, 'Kode sesi', 1, 12).toUpperCase();
    const [exam] = await db.select().from(exams).where(eq(exams.code, code));
    const status = exam && statusOf(exam);
    // Peserta lama boleh membuka lagi sesi yang sudah selesai, untuk mengirim atau melihat hasil.
    const [taken] = exam ? await db.select({ id: examParticipants.id }).from(examParticipants)
      .where(and(eq(examParticipants.examId, exam.id), eq(examParticipants.studentId, c.get('session').userId))) : [];
    if (taken && exam.startedAt) return c.json({ examId: exam.id });
    if (status !== 'open' && status !== 'running') fail(404, 'Sesi tidak ditemukan atau sudah selesai. Periksa kode dari pengawas.');
    const [me] = await db.select().from(students).where(eq(students.id, c.get('session').userId));
    const [invited] = await db.select().from(examClasses)
      .where(and(eq(examClasses.examId, exam.id), eq(examClasses.classId, me.classId)));
    if (!invited) fail(403, 'Sesi ini bukan untuk kelasmu.');

    // Satu versi per kelompok; urutan nomor dan opsi diacak, lalu disimpan sekali saja.
    const all = await db.select().from(examQuestions).where(eq(examQuestions.examId, exam.id));
    const byGroup = Map.groupBy(all, (q) => q.groupId);
    const paper: Paper = shuffle([...byGroup.values()])
      .map((versions) => ({ q: versions[randomInt(versions.length)].id, order: shuffle([0, 1, 2, 3]) }));
    const [cls] = await db.select().from(classes).where(eq(classes.id, me.classId));
    await db.insert(examParticipants)
      .values({ examId: exam.id, studentId: me.id, nis: me.nis, name: me.name, className: cls.name, paper }).onConflictDoNothing();
    return c.json({ examId: exam.id });
  });

  const mine = async (raw: string, studentId: number) => {
    const examId = id(raw);
    const [row] = await db.select().from(examParticipants).innerJoin(exams, eq(exams.id, examParticipants.examId))
      .where(and(eq(examParticipants.examId, examId), eq(examParticipants.studentId, studentId)));
    if (!row) fail(404, 'Sesi tidak ditemukan.');
    const { id: participantId, joinedAt, paper } = row.exam_participants;
    return { exam: row.exams, participant: row.exam_participants, paper, participantId, paperId: `${participantId}-${joinedAt.getTime()}` };
  };

  app.get('/student/exams/:id/package', ...student, async (c) => {
    const { exam, paper, paperId } = await mine(c.req.param('id'), c.get('session').userId);
    const rows = await db.select().from(examQuestions).where(eq(examQuestions.examId, exam.id));
    const byId = new Map(rows.map((q) => [q.id, q]));
    const list = await Promise.all(paper.map(async ({ q, order }) => {
      const item = byId.get(q)!;
      // Gambar ikut di dalam paket: tersimpan offline dan tidak bisa diintip sebelum mulai.
      const image = item.image ? await dataUrl(item.image) : null;
      return { id: q, topic: item.topic, text: item.text, options: order.map((i) => item.options[i]), image };
    }));
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', Buffer.from(exam.packageKey, 'base64'), iv);
    const data = Buffer.concat([cipher.update(JSON.stringify({ questions: list })), cipher.final(), cipher.getAuthTag()]);
    return c.json({ paperId, name: exam.name, bankName: exam.bankName, durationMin: exam.durationMin, count: list.length, iv: iv.toString('base64'), data: data.toString('base64') });
  });

  app.post('/student/exams/:id/ready', ...student, async (c) => {
    const { participantId } = await mine(c.req.param('id'), c.get('session').userId);
    await db.update(examParticipants).set({ readyAt: new Date() }).where(eq(examParticipants.id, participantId));
    return c.json({ ok: true });
  });

  app.get('/student/exams/:id/status', ...student, async (c) => {
    const { exam, participant, paperId } = await mine(c.req.param('id'), c.get('session').userId);
    const status = statusOf(exam);
    const submitted = !!participant.submittedAt;
    // Detak jantung untuk pantauan; cukup ditulis tiap beberapa detik.
    if (!participant.lastSeenAt || Date.now() - +participant.lastSeenAt > 5000)
      await db.update(examParticipants).set({ lastSeenAt: new Date(), device: deviceName(c.req.header('user-agent')) })
        .where(eq(examParticipants.id, participant.id));
    return c.json({
      paperId, status, cancelled: status === 'ended' && !exam.startedAt, serverNow: new Date(), endsAt: exam.endsAt, submitted, answers: participant.answers,
      key: status === 'running' ? exam.packageKey : undefined,
      graceSec: exam.graceSec, warnedAt: participant.warnedAt,
      score: submitted && exam.showScore ? grade(participant, await keysOf(db, exam.id)) : undefined,
    });
  });

  app.post('/student/exams/:id/events', ...student, async (c) => {
    const { exam, participantId } = await mine(c.req.param('id'), c.get('session').userId);
    if (!exam.startedAt) fail(409, 'Ujian belum dimulai.');
    const b = await body(c);
    const list = Array.isArray(b.events) && b.events.length <= MAX_EVENTS ? (b.events as Record<string, unknown>[])
      : fail(400, 'Data kejadian tidak valid.');
    const now = Date.now();
    // Perangkat mengirim "berapa lama yang lalu", sehingga jam HP yang salah tidak berpengaruh.
    const incoming = list.map((item) => {
      const { id: key, ago, seconds } = item ?? {};
      const ok = typeof key === 'string' && key.length > 0 && key.length <= 40
        && Number.isFinite(ago) && (ago as number) >= 0 && Number.isFinite(seconds) && (seconds as number) >= 0;
      if (!ok) fail(400, 'Data kejadian tidak valid.');
      const at = Math.max(+exam.startedAt!, now - (ago as number));
      // Waktu sesudah ujian berakhir bukan pelanggaran.
      const max = Math.max(0, (+exam.endsAt! - at) / 1000);
      return { id: key as string, at: new Date(at).toISOString(), received: new Date(now).toISOString(), seconds: Math.round(Math.min(seconds as number, max)) };
    }).filter((e) => e.seconds >= 2);
    await db.transaction(async (tx) => {
      const [p] = await tx.select().from(examParticipants).where(eq(examParticipants.id, participantId)).for('update');
      // Id yang sama = kejadian yang sama, dikirim lagi setelah siswa kembali dengan durasi lebih panjang.
      const byId = new Map(p.events.map((e) => [e.id, e]));
      for (const e of incoming) {
        const old = byId.get(e.id);
        // Memanjang sesudah "Tandai Aman" berarti ada yang belum dilihat pengawas.
        if (!old) byId.set(e.id, e);
        else if (e.seconds > old.seconds) byId.set(e.id, { ...old, seconds: e.seconds, received: e.received });
      }
      const events = [...byId.values()].slice(0, MAX_EVENTS);
      await tx.update(examParticipants).set({ events }).where(eq(examParticipants.id, participantId));
    });
    return c.json({ ok: true });
  });

  app.post('/student/exams/:id/answers', ...student, async (c) => {
    const { exam, participantId } = await mine(c.req.param('id'), c.get('session').userId);
    const b = await body(c);
    const list = Array.isArray(b.answers) && b.answers.length <= MAX_QUESTIONS ? (b.answers as Record<string, unknown>[])
      : fail(400, 'Data jawaban tidak valid.');

    // Kunci baris: kiriman otomatis dan tombol Kumpulkan bisa datang bersamaan.
    await db.transaction(async (tx) => {
      const [p] = await tx.select().from(examParticipants).where(eq(examParticipants.id, participantId)).for('update');
      if (p.submittedAt) return; // kirim ulang setelah sukses: tidak mengubah apa pun
      const deadline = exam.endsAt ? Math.max(+exam.endsAt + LATE_MINUTES * 60_000, +(p.lateUntil ?? 0)) : 0;
      if (!exam.startedAt) fail(409, 'Ujian belum dimulai.');
      if (Date.now() > deadline) fail(409, 'Waktu pengiriman sudah lewat. Minta guru menekan "Izinkan susulan".');

      const inPaper = new Set(p.paper.map((x) => x.q));
      const answers = { ...p.answers };
      for (const item of list) {
        const { q, c: choice, rev } = (item ?? {}) as { q: number; c: number | null; rev: number };
        const validChoice = choice === null || (Number.isInteger(choice) && choice >= 0 && choice <= 3);
        if (!inPaper.has(q) || !validChoice || !Number.isInteger(rev) || rev < 1) fail(400, 'Data jawaban tidak valid.');
        if (rev > (answers[q]?.rev ?? 0)) answers[q] = { c: choice, doubt: item.doubt === true, rev };
      }
      // Lama di tiap soal hanya bisa bertambah.
      const times = { ...p.times };
      for (const [q, seconds] of Object.entries((b.times ?? {}) as Record<string, unknown>)) {
        if (!inPaper.has(Number(q))) continue;
        if (!Number.isInteger(seconds) || (seconds as number) < 0) fail(400, 'Data jawaban tidak valid.');
        times[q] = Math.min(86_400, Math.max(times[q] ?? 0, seconds as number));
      }
      await tx.update(examParticipants).set({ answers, times, submittedAt: b.submit === true ? new Date() : null })
        .where(eq(examParticipants.id, participantId));
    });
    const [after] = await db.select({ at: examParticipants.submittedAt }).from(examParticipants).where(eq(examParticipants.id, participantId));
    return c.json({ submitted: !!after.at });
  });

  return app;
}
