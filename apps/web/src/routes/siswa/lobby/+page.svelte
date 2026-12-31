<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount, untrack } from 'svelte';
  import { answer, merge, pending, unsent, type Question } from '#lib/answers.ts';
  import { api, ApiError } from '#lib/api.ts';
  import { monotonic } from '#lib/clock.ts';
  import Exam from '#lib/Exam.svelte';
  import { watchFocus } from '#lib/focus.ts';
  import FocusWarning from '#lib/FocusWarning.svelte';
  import { open, packages, type Saved } from '#lib/offline.ts';
  import { lastStudent } from '#lib/pending.ts';

  const examId = Number(page.url.searchParams.get('sesi'));
  let saved = $state<Saved>();
  let online = $state(true);
  let ended = $state(false);
  let blocked = $state('');
  let error = $state('');
  let questions = $state.raw<Question[]>([]);
  let sendError = $state('');
  let sending = false;
  const time = monotonic();
  let now = $state(time.now());

  let stored = $state(false); // benar-benar tersimpan di perangkat, bukan hanya di memori
  let reported = false;

  let graceSec = $state(10);
  let warnedAt = $state<string | null>(null);
  let away = $state<{ id: string; since: number }>(); // sedang di luar layar ujian
  let returned = $state<number>(); // lama keluar terakhir, untuk ditampilkan sekali
  let graceTimer: ReturnType<typeof setTimeout>;
  const awayKey = () => `left:${examId}:${saved?.nis}`;

  // Disimpan juga di localStorage (sinkron), supaya tetap tercatat bila halaman ditutup saat di luar.
  function leave() {
    if (away || !saved) return;
    away = { id: Math.random().toString(36).slice(2) + Date.now().toString(36), since: Date.now() };
    localStorage.setItem(awayKey(), JSON.stringify(away));
    // Lewat jeda toleransi langsung dicatat, tidak menunggu siswa kembali.
    graceTimer = setTimeout(record, graceSec * 1000 + 500);
  }

  async function record() {
    if (!away || !saved) return;
    const seconds = Math.round((Date.now() - away.since) / 1000);
    if (seconds < 2) return; // sentuhan tak sengaja
    const events = (saved.events ??= []);
    const found = events.find((e) => e.id === away!.id);
    if (found) Object.assign(found, { seconds, sent: false });
    else events.push({ id: away.id, at: away.since, seconds, sent: false });
    await store();
    await pushEvents();
  }

  function back() {
    if (!away) return;
    clearTimeout(graceTimer);
    const seconds = Math.round((Date.now() - away.since) / 1000);
    record();
    away = undefined;
    localStorage.removeItem(awayKey());
    if (seconds >= 2) returned = seconds;
  }

  const unsentEvents = () => saved?.events?.filter((e) => !e.sent) ?? [];

  async function pushEvents() {
    const target = saved;
    const list = unsentEvents().map((e) => ({ id: e.id, ago: Math.max(0, Date.now() - e.at), seconds: e.seconds }));
    if (!target || !list.length) return;
    try {
      await api('POST', `/student/exams/${examId}/events`, { events: list });
      for (const sent of list) {
        const e = target.events!.find((x) => x.id === sent.id)!;
        if (e.seconds === sent.seconds) e.sent = true;
      }
      if (saved === target) await store();
    } catch {
      // tetap di perangkat, dicoba lagi pada putaran berikutnya
    }
  }

  async function download(nis: string) {
    const pkg = await api('GET', `/student/exams/${examId}/package`, undefined, 180_000);
    saved = { ...pkg, examId, nis } as Saved;
    questions = [];
    reported = false;
    await store();
  }

  async function store() {
    try {
      saved!.seen = now = time.now();
      await packages.put($state.snapshot(saved!));
      stored = true;
    } catch {
      stored = false; // penyimpanan penuh atau diblokir; dicoba lagi pada putaran berikutnya
    }
  }

  async function load(nis: string) {
    const found = await packages.get([examId, nis]).catch(() => undefined);
    if (found) { time.atLeast(found.seen ?? 0); now = time.now(); saved = found; stored = true; }
  }

  async function sync() {
    try {
      const { nis, name, className } = await api('GET', '/student/profile');
      lastStudent.set(nis);
      if (saved?.nis !== nis) { saved = undefined; stored = false; questions = []; await load(nis); }
      if (!saved) await download(nis);
      let res = await api('GET', `/student/exams/${examId}/status`);
      // Salinan lama (mis. database sekolah diulang atau siswa didaftarkan ulang) diganti.
      if (saved!.paperId !== res.paperId) await download(nis);
      online = true;
      error = '';
      ended = res.status === 'ended';
      graceSec = res.graceSec;
      warnedAt = res.warnedAt;
      const s = saved!;
      s.student = { name, className };
      if (res.key) {
        s.key = res.key;
        s.deadline = (now = time.now()) + Date.parse(res.endsAt) - Date.parse(res.serverNow);
      }
      merge(s, res.answers);
      // Terkunci karena jam HP melompat, padahal server bilang waktunya masih ada: buka lagi.
      if (s.auto && res.status === 'running' && !res.submitted && s.deadline! > now) s.submitting = s.auto = false;
      if (res.submitted) { s.submitting = s.submitted = true; s.score = res.score; }
      await store();
      if (stored && !reported) {
        await api('POST', `/student/exams/${examId}/ready`, {});
        reported = true;
      }
    } catch (e) {
      const status = e instanceof ApiError ? e.status : -1;
      if (status === 0 || status >= 500) {
        online = false;
        if (!saved) await load(lastStudent.get());
      } else if (status === 401) blocked = 'Sesimu sudah berakhir atau direset pengawas. Masuk lagi.';
      else if (status === 404 || status === 403) blocked = 'Sesi tidak ditemukan.';
      else error = (e as Error).message;
    }
    if (saved?.key && !questions.length) {
      try { questions = open($state.snapshot(saved)).questions; }
      catch {
        // Unduh ulang pada putaran berikutnya.
        await packages.delete([examId, saved.nis]).catch(() => {});
        saved = undefined;
        stored = false;
        error = 'Paket soal rusak, mengunduh ulang…';
      }
    }
  }

  const hasWork = (s: Saved) => !!s.key || Object.keys(s.answers ?? {}).length > 0;

  // Waktu habis atau guru mengakhiri: jawaban dikunci lalu dikumpulkan otomatis.
  // Hanya dipanggil sesudah sync(), supaya batas waktu dari server sudah dipakai bila tersambung.
  async function lockIfOver() {
    if (!saved || saved.submitting || !hasWork(saved)) return;
    if (ended || (!!saved.deadline && time.now() >= saved.deadline)) {
      back(); // masih di luar saat waktu habis: tetap dicatat
      saved.submitting = saved.auto = true;
      await store();
    }
  }

  async function push() {
    const target = saved;
    if (!target || sending || !pending(target)) return;
    sending = true;
    const answers = unsent(target);
    const submitNow = !!target.submitting;
    try {
      const res = await api('POST', `/student/exams/${examId}/answers`, { answers, submit: submitNow });
      for (const a of answers) {
        const current = target.answers![a.q];
        if (current.rev === a.rev) current.sent = true;
      }
      if (res.submitted) target.submitting = target.submitted = true;
      sendError = '';
      if (saved === target) await store();
    } catch (e) {
      const status = e instanceof ApiError ? e.status : -1;
      if (status === 0 || status >= 500) online = false;
      else if (status === 401) blocked = 'Sesimu sudah berakhir atau direset pengawas. Jawaban tetap tersimpan di perangkat. Masuk lagi.';
      else sendError = (e as Error).message;
    } finally {
      sending = false;
    }
  }

  async function choose(q: number, patch: { c?: number; doubt?: boolean }) {
    const at = time.now();
    if (saved!.deadline && at >= saved!.deadline) return;
    answer(saved!, q, patch, at);
    await store();
    await push();
  }

  async function submit() {
    const s = saved!;
    // Ditulis ke perangkat dulu, baru layar berubah: muat ulang sesudahnya tidak membuka jawaban lagi.
    await packages.put({ ...$state.snapshot(s), submitting: true, auto: false }).catch(() => (stored = false));
    s.submitting = true;
    s.auto = false;
    await push();
  }

  // Pengawasan hanya aktif selama layar soal tampil.
  const active = $derived(!blocked && !!saved && !!questions.length && !saved.submitting && !(ended || (!!saved.deadline && now >= saved.deadline)));
  $effect(() => {
    if (!active) return;
    return untrack(() => {
      const left = localStorage.getItem(awayKey()); // halaman ditutup atau dimuat ulang saat di luar
      if (left) { away = JSON.parse(left); back(); }
      return watchFocus(leave, back);
    });
  });

  // Selesai bila server sudah menerima; nilai diambil lewat satu putaran status lagi.
  let finished = false;

  onMount(() => {
    if (!examId) { goto('/siswa'); return; }
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      const wasSubmitted = !!saved?.submitted;
      await sync();
      await lockIfOver();
      await pushEvents();
      await push();
      finished = wasSubmitted && online && !unsentEvents().length;
      // Tanpa kunci soal tidak ada yang bisa dikirim, jadi berhenti begitu sesi selesai.
      if (!stopped && !blocked && !finished && !(ended && !(saved && hasWork(saved)))) timer = setTimeout(loop, 3000);
    };
    loop();
    const tick = setInterval(() => (now = time.now()), 1000);
    return () => {
      if (active) leave(); // pindah halaman di tengah ujian; waktu habis bukan "keluar"
      stopped = true; clearTimeout(timer); clearInterval(tick);
    };
  });

  const timeUp = $derived(ended || (!!saved?.deadline && now >= saved.deadline));
</script>

{#if active && saved}
  <FocusWarning {away} {returned} {graceSec} {now} count={(saved.events?.length ?? 0)} onclose={() => (returned = undefined)}
    warning={warnedAt && warnedAt !== saved.warnAck ? warnedAt : ''} onack={() => { saved!.warnAck = warnedAt!; store(); }} />
  <Exam {saved} {questions} {online} {now} notice={stored ? sendError || error : 'Penyimpanan perangkat bermasalah. Jangan tutup halaman ini dan beri tahu pengawas.'} onanswer={choose} onsubmit={submit} />
{:else}
<main class="flex min-h-dvh items-center justify-center p-4">
  <div class="card w-full max-w-md space-y-4 p-6 text-center">
    {#if blocked}
      <h1 class="text-xl font-bold">Tidak Bisa Melanjutkan</h1>
      <p class="alert" role="alert">{blocked}</p>
      <a class="btn-primary w-full" href="/">Kembali</a>
    {:else if saved?.submitted}
      <h1 class="text-xl font-bold">Ujian Berhasil Dikumpulkan</h1>
      <p class="text-sm text-slate-600">Terima kasih, {saved.student?.name} • {saved.name}</p>
      <p class="rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">Jawabanmu sudah diterima server.</p>
      {#if saved.score}
        <p class="text-sm text-slate-600">Nilai</p>
        <p class="text-4xl font-bold text-primary" data-testid="nilai">{saved.score.value} / 100</p>
        <p class="text-sm">{saved.score.correct} dari {saved.score.total} soal benar</p>
      {/if}
      <a class="btn-primary w-full" href="/siswa">Kembali ke Halaman Awal</a>
    {:else if saved?.submitting}
      <h1 class="text-xl font-bold">Mengirim Jawaban…</h1>
      <p class="alert" role="status">Jawaban tersimpan di perangkat dan akan terkirim otomatis. Jangan tutup halaman ini.
        {online ? '' : 'Dekati sumber Wi-Fi.'}</p>
      {#if sendError}<p class="alert" role="alert">{sendError}</p>{/if}
    {:else if timeUp}
      <h1 class="text-xl font-bold">Waktu Ujian Habis</h1>
      <p class="text-sm text-slate-600">Sesi ini sudah selesai.</p>
      <a class="btn-primary w-full" href="/siswa">Kembali</a>
    {:else}
      <p class="rounded-full px-3 py-1 text-sm font-semibold {online ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}" data-testid="koneksi">
        {online ? 'Tersambung' : 'Offline, sedang mencoba menyambung'}</p>
      {#if saved}
        <h1 class="text-xl font-bold">{saved.name}</h1>
        <p class="text-sm text-slate-600">{saved.bankName} • {saved.count} soal</p>
        {#if stored}<p class="font-semibold text-emerald-700">✓ Soal sudah tersimpan di perangkat</p>
        {:else}<p class="alert">Soal belum bisa disimpan di perangkat. Jangan tutup halaman ini dan beri tahu pengawas.</p>{/if}
        <p class="text-sm" role="status">Menunggu pengawas memulai ujian. Jangan tutup halaman ini.</p>
      {:else}
        <p class="text-sm" role="status">{online ? 'Mengunduh soal…' : 'Soal belum terunduh. Dekati sumber Wi-Fi.'}</p>
      {/if}
      {#if error}<p class="alert" role="alert">{error}</p>{/if}
    {/if}
  </div>
</main>
{/if}
