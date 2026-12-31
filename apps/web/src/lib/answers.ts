import type { Saved } from './offline.ts';

export type Question = import('./offline.ts').Paper['questions'][number];
type Remote = Record<string, { c: number | null; doubt: boolean; rev: number }>;

/** Jawaban server (mis. dari perangkat lama) hanya menang bila revisinya lebih baru. */
export function merge(saved: Saved, remote: Remote) {
  saved.answers ??= {};
  const answers = saved.answers; // dibaca ulang: hasil `??=` bukan proxy reaktif
  for (const [q, a] of Object.entries(remote)) {
    const mine = answers[Number(q)];
    if (!mine || a.rev > mine.rev) answers[Number(q)] = { ...a, sent: true };
  }
}

export function answer(saved: Saved, q: number, patch: { c?: number; doubt?: boolean }, at: number) {
  if (saved.submitting) return;
  const old = (saved.answers ??= {})[q] ?? { c: null, doubt: false, rev: 0, sent: true };
  saved.answers[q] = { ...old, ...patch, rev: Math.max(old.rev + 1, Math.floor(at)), sent: false };
}

// `rev` memakai waktu, supaya pilihan yang lebih baru menang walau dibuat di perangkat lain.
export const unsent = (saved: Saved) =>
  Object.entries(saved.answers ?? {}).filter(([, a]) => !a.sent)
    .map(([q, a]) => ({ q: Number(q), c: a.c, doubt: a.doubt, rev: a.rev }));

export const pending = (saved: Saved) => !saved.submitted && (!!saved.submitting || unsent(saved).length > 0);
