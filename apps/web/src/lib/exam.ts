export type Exam = {
  id: number; name: string; bankName: string; durationMin: number; graceSec: number; started: boolean; code: string; status: 'draft' | 'open' | 'running' | 'ended';
  endsAt: string | null; serverNow: string; classNames: string[]; questionCount: number; joined: number; ready: number; mine: boolean;
};
export const STATUS = { draft: 'Draf', open: 'Lobby dibuka', running: 'Berlangsung', ended: 'Selesai' };

export function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');
}
