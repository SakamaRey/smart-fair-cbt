import type { Answers, Paper } from './db/schema.ts';

export type ReportQuestion = { id: number; topic: string; level: string; text: string; options: string[]; answer: string };
export type ReportParticipant = { nis: string; name: string; className: string; paper: Paper; answers: Answers; times: Record<string, number> };
export type Flag = 'sulit' | 'pengecoh' | 'kunci';

const MIN_FOR_FLAGS = 5; // di bawah ini persentase terlalu kebetulan
const MIN_FOR_KEY_CHECK = 10;
const FAST_SECONDS = 5;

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

  // Kelompok atas dan bawah (27%) untuk mengenali soal yang kuncinya mungkin salah.
  const ranked = results.toSorted((a, b) => b.value - a.value);
  const size = Math.ceil(ranked.length * 0.27);
  const rightRate = (group: typeof ranked, id: number) => {
    const rows = group.flatMap((r) => r.rows.filter((x) => x.question.id === id));
    return rows.length ? rows.filter((x) => x.right).length / rows.length : null;
  };

  const items = questions.map((q, index) => {
    const rows = results.flatMap((r) => r.rows.filter((x) => x.question.id === q.id));
    const choices = [0, 1, 2, 3].map((i) => rows.filter((x) => x.choice === i).length);
    const key = 'ABCD'.indexOf(q.answer);
    const percent = percentOf(choices[key], rows.length);
    const flags: Flag[] = [];
    if (rows.length >= MIN_FOR_FLAGS) {
      if (percent < 30) flags.push('sulit');
      if (choices.some((n, i) => i !== key && (n > choices[key] || n >= rows.length * 0.4))) flags.push('pengecoh');
      const top = rightRate(ranked.slice(0, size), q.id), bottom = rightRate(ranked.slice(-size), q.id);
      if (rows.length >= MIN_FOR_KEY_CHECK && top !== null && bottom !== null && top < bottom) flags.push('kunci');
    }
    const times = rows.flatMap((x) => (x.seconds === undefined ? [] : [x.seconds]));
    return {
      id: q.id, no: index + 1, topic: q.topic, level: q.level, text: q.text, options: q.options, answer: q.answer,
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
