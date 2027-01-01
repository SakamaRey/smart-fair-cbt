import type { Answers, Paper } from './db/schema.ts';

export type ReportQuestion = { id: number; groupId?: string; topic: string; level: string; text: string; options: string[]; answer: string };
export type ReportParticipant = { nis: string; name: string; className: string; paper: Paper; answers: Answers; times: Record<string, number> };
export type Flag = 'sulit' | 'pengecoh' | 'kunci';

const MIN_FOR_FLAGS = 5; // di bawah ini persentase terlalu kebetulan
const MIN_FOR_KEY_CHECK = 10;
const FAST_SECONDS = 5;
const KEY_GAP = 0.3; // selisih atas-bawah sebesar ini baru dianggap mencurigakan

const percentOf = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
const mean = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);

export function buildReport(questions: ReportQuestion[], participants: ReportParticipant[], kkm: number) {
  const byId = new Map(questions.map((q) => [q.id, q]));
  // Yang tidak menjawab satu pun dianggap tidak mengerjakan, supaya tidak merusak angka.
  const taken = participants.filter((p) => Object.values(p.answers).some((a) => a.c !== null));

  const results = taken.map((p) => {
    const rows = p.paper.map(({ q, order }) => {
      const question = byId.get(q)!;
      const c = p.answers[q]?.c;
      const choice = c == null ? null : order[c];
      return { question, choice, right: choice === 'ABCD'.indexOf(question.answer), seconds: p.times[q] };
    });
    return { p, rows, value: percentOf(rows.filter((r) => r.right).length, rows.length) };
  });

  const topics = [...Map.groupBy(questions, (q) => q.topic)].map(([topic, list]) => {
    const scores = results.map((r) => r.rows.filter((x) => x.question.topic === topic)).filter((rows) => rows.length)
      .map((rows) => percentOf(rows.filter((x) => x.right).length, rows.length));
    const perPaper = results[0]?.rows.filter((x) => x.question.topic === topic).length;
    return { topic, percent: percentOf(scores.filter((s) => s >= kkm).length, scores.length), questions: perPaper ?? list.length };
  });

  const ranked = results.toSorted((a, b) => b.value - a.value);

  // Apakah siswa yang kuat di soal LAIN justru lebih sering salah di soal ini? Dibandingkan di antara
  // yang mendapat soal yang sama; nilai seri tidak dipecah, supaya urutan nama tidak berpengaruh.
  const suspectKey = (id: number) => {
    const takers = results.flatMap((r) => {
      const row = r.rows.find((x) => x.question.id === id);
      return row ? [{ right: row.right, rest: percentOf(r.rows.filter((x) => x.right && x !== row).length, r.rows.length - 1) }] : [];
    }).toSorted((a, b) => b.rest - a.rest);
    if (takers.length < MIN_FOR_KEY_CHECK) return false;
    const size = Math.ceil(takers.length * 0.27);
    const high = takers[size - 1].rest, low = takers[takers.length - size].rest;
    if (high <= low) return false;
    const rate = (group: typeof takers) => group.filter((t) => t.right).length / group.length;
    return rate(takers.filter((t) => t.rest <= low)) - rate(takers.filter((t) => t.rest >= high)) >= KEY_GAP;
  };

  // Versi serupa berbagi satu nomor: 3A, 3B, ...
  const numbers = [...Map.groupBy(questions, (q) => q.groupId ?? String(q.id)).values()];
  const labels = new Map(numbers.flatMap((versions, n) =>
    versions.map((q, v) => [q.id, `${n + 1}${versions.length > 1 ? String.fromCharCode(65 + v) : ''}`])));

  const items = questions.map((q) => {
    const rows = results.flatMap((r) => r.rows.filter((x) => x.question.id === q.id));
    const choices = [0, 1, 2, 3].map((i) => rows.filter((x) => x.choice === i).length);
    const key = 'ABCD'.indexOf(q.answer);
    const percent = percentOf(choices[key], rows.length);
    const flags: Flag[] = [];
    if (rows.length >= MIN_FOR_FLAGS) {
      if (percent < 30) flags.push('sulit');
      if (choices.some((n, i) => i !== key && (n > choices[key] || n >= rows.length * 0.4))) flags.push('pengecoh');
      if (suspectKey(q.id)) flags.push('kunci');
    }
    // Yang hanya lewat lalu mengosongkan tidak ikut rata-rata.
    const times = rows.flatMap((x) => (x.choice === null || x.seconds === undefined ? [] : [x.seconds]));
    return {
      id: q.id, label: labels.get(q.id)!, topic: q.topic, level: q.level, text: q.text, options: q.options, answer: q.answer,
      given: rows.length, percent, choices, blank: rows.filter((x) => x.choice === null).length,
      avgSeconds: times.length ? Math.round(mean(times)) : null, flags,
    };
  });

  const guessers = results.flatMap(({ p, rows }) => {
    const answered = rows.filter((x) => x.choice !== null);
    const fast = answered.filter((x) => x.seconds !== undefined && x.seconds < FAST_SECONDS).length;
    return fast >= 3 && fast >= answered.length * 0.3
      ? [{ nis: p.nis, name: p.name, className: p.className, fast, answered: answered.length }] : [];
  });

  return {
    summary: {
      average: Math.round(mean(results.map((r) => r.value)) * 10) / 10,
      passed: results.filter((r) => r.value >= kkm).length,
      taken: taken.length,
      absent: participants.length - taken.length,
    },
    topics, items, guessers,
    students: ranked.map(({ p, value }) => ({ nis: p.nis, name: p.name, className: p.className, value })),
  };
}
