<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import { api, ApiError } from '#lib/api.ts';
  import { clock } from '#lib/exam.ts';
  import { open, packages, type Saved } from '#lib/offline.ts';
  import { lastStudent } from '#lib/pending.ts';

  const examId = Number(page.url.searchParams.get('sesi'));
  let saved = $state<Saved>();
  let online = $state(true);
  let ended = $state(false);
  let blocked = $state('');
  let error = $state('');
  let ready = $state(0);
  let now = $state(Date.now());

  let stored = $state(false); // benar-benar tersimpan di perangkat, bukan hanya di memori
  let reported = false;

  async function download(nis: string) {
    const pkg = await api('GET', `/student/exams/${examId}/package`, undefined, 180_000);
    saved = { ...pkg, examId, nis } as Saved;
    ready = 0;
    reported = false;
    await store();
  }

  async function store() {
    try {
      await packages.put($state.snapshot(saved!));
      stored = true;
    } catch {
      stored = false; // penyimpanan penuh atau diblokir; dicoba lagi pada putaran berikutnya
    }
  }

  async function load(nis: string) {
    const found = await packages.get([examId, nis]).catch(() => undefined);
    if (found) { saved = found; stored = true; }
  }

  async function sync() {
    try {
      const { nis } = await api('GET', '/student/profile');
      lastStudent.set(nis);
      if (saved?.nis !== nis) { saved = undefined; stored = false; ready = 0; await load(nis); }
      if (!saved) await download(nis);
      let res = await api('GET', `/student/exams/${examId}/status`);
      // Salinan lama (mis. database sekolah diulang atau siswa didaftarkan ulang) diganti.
      if (saved!.paperId !== res.paperId) await download(nis);
      online = true;
      error = '';
      ended = res.status === 'ended';
      if (res.key) {
        saved = { ...saved!, key: res.key, deadline: Date.now() + Date.parse(res.endsAt) - Date.parse(res.serverNow) };
      }
      if (!stored || res.key) await store();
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
    if (saved?.key && !ready) {
      try { ready = open($state.snapshot(saved)).questions.length; }
      catch {
        // Unduh ulang pada putaran berikutnya.
        await packages.delete([examId, saved.nis]).catch(() => {});
        saved = undefined;
        stored = false;
        error = 'Paket soal rusak, mengunduh ulang…';
      }
    }
  }

  onMount(() => {
    if (!examId) { goto('/siswa'); return; }
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      await sync();
      if (!stopped && !blocked && !ended) timer = setTimeout(loop, 3000);
    };
    loop();
    const tick = setInterval(() => (now = Date.now()), 1000);
    return () => { stopped = true; clearTimeout(timer); clearInterval(tick); };
  });

  const timeUp = $derived(ended || (!!saved?.deadline && now >= saved.deadline));
</script>

<main class="flex min-h-dvh items-center justify-center p-4">
  <div class="card w-full max-w-md space-y-4 p-6 text-center">
    {#if blocked}
      <h1 class="text-xl font-bold">Tidak Bisa Melanjutkan</h1>
      <p class="alert" role="alert">{blocked}</p>
      <a class="btn-primary w-full" href="/">Kembali</a>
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
        {#if ready}
          <p class="font-mono text-4xl font-bold">{clock(saved.deadline! - now)}</p>
          <p class="text-sm" role="status">Ujian sudah dimulai. {ready} soal siap dikerjakan.</p>
          <p class="text-xs text-slate-500">Layar pengerjaan soal dibuat di tahap berikutnya.</p>
        {:else}
          <p class="text-sm" role="status">Menunggu pengawas memulai ujian. Jangan tutup halaman ini.</p>
        {/if}
      {:else}
        <p class="text-sm" role="status">{online ? 'Mengunduh soal…' : 'Soal belum terunduh. Dekati sumber Wi-Fi.'}</p>
      {/if}
      {#if error}<p class="alert" role="alert">{error}</p>{/if}
    {/if}
  </div>
</main>
