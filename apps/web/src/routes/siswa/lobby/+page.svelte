<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import { api, ApiError } from '#lib/api.ts';
  import { clock } from '#lib/exam.ts';
  import { open, packages, type Saved } from '#lib/offline.ts';

  const examId = Number(page.url.searchParams.get('sesi'));
  let saved = $state<Saved>();
  let online = $state(true);
  let ended = $state(false);
  let blocked = $state('');
  let error = $state('');
  let ready = $state(0);
  let now = $state(Date.now());

  function remember(nis?: string) {
    try {
      if (nis) localStorage.setItem('nis', nis);
      return nis ?? localStorage.getItem('nis') ?? '';
    } catch { return nis ?? ''; }
  }

  async function sync() {
    try {
      const nis = remember((await api('GET', '/student/profile')).nis);
      if (saved?.nis !== nis) saved = await packages.get([examId, nis]);
      if (!saved) {
        const pkg = await api('GET', `/student/exams/${examId}/package`);
        saved = { ...pkg, examId, nis };
        await packages.put($state.snapshot(saved!));
      }
      const res = await api('GET', `/student/exams/${examId}/status`);
      online = true;
      error = '';
      ended = res.status === 'ended';
      if (res.key) {
        const deadline = Date.now() + Date.parse(res.endsAt) - Date.parse(res.serverNow);
        saved = { ...saved!, key: res.key, deadline };
        await packages.put($state.snapshot(saved));
      }
    } catch (e) {
      const status = e instanceof ApiError ? e.status : -1;
      if (status === 0 || status >= 500) {
        online = false;
        saved ??= await packages.get([examId, remember()]);
      } else if (status === 401) blocked = 'Sesimu sudah berakhir atau direset pengawas. Masuk lagi.';
      else if (status === 404 || status === 403) blocked = 'Sesi tidak ditemukan.';
      else error = (e as Error).message;
    }
    if (saved?.key && !ready) {
      try { ready = open($state.snapshot(saved)).questions.length; }
      catch { error = 'Paket soal rusak. Hubungi pengawas.'; }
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
        <p class="font-semibold text-emerald-700">✓ Soal sudah tersimpan di perangkat</p>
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
