/**
 * Jam yang tidak bisa dimundurkan lewat setelan HP. performance.now() tidak ikut setelan jam,
 * tetapi bisa berhenti saat HP tidur, jadi dipakai selisih yang terbesar dari keduanya.
 */
export function monotonic() {
  let wall = Date.now(), perf = performance.now(), now = wall;
  return {
    now() {
      const w = Date.now(), p = performance.now();
      now += Math.max(0, p - perf, w - wall);
      wall = w;
      perf = p;
      return now;
    },
    atLeast(time: number) { now = Math.max(now, time); },
  };
}
