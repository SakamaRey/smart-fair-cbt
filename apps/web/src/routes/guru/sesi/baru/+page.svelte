<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import { api } from '#lib/api.ts';
  import type { Question } from '#lib/types.ts';

  let banks = $state<{ id: number; name: string; questionCount: number }[]>([]);
  let classes = $state<{ id: number; name: string; studentCount: number }[]>([]);
  let questions = $state<Question[]>([]);
  let name = $state('');
  let bankId = $state(0);
  let classIds = $state<number[]>([]);
  let durationMin = $state(60);
  let showScore = $state(true);
  let graceSec = $state(10);
  let mode = $state<'manual' | 'random'>('manual');
  let picked = $state<string[]>([]);
  let counts = $state<Record<string, number>>({});
  let error = $state('');
  let busy = $state(false);

  // Satu nomor = satu kelompok versi.
  const numbers = $derived([...Map.groupBy(questions, (q) => q.groupId)].map(([id, versions]) => ({ id, first: versions[0], versions: versions.length })));
  const topics = $derived([...Map.groupBy(numbers, (n) => n.first.topic)].map(([topic, list]) => ({ topic, max: list.length })));
  const total = $derived(mode === 'manual' ? picked.length : topics.reduce((sum, t) => sum + (counts[t.topic] || 0), 0));

  onMount(async () => {
    try { [banks, classes] = await Promise.all([api('GET', '/teacher/banks'), api('GET', '/teacher/classes')]); }
    catch (e) { error = (e as Error).message; return; }
    // Dari laporan: "Buat Sesi Remedial" mengisi bank dan topik yang lemah.
    const wanted = banks.find((b) => b.name === page.url.searchParams.get('bank'));
    if (!wanted) return;
    bankId = wanted.id;
    await chooseBank();
    const topik = page.url.searchParams.get('topik');
    const found = topics.find((t) => t.topic === topik);
    if (found) { mode = 'random'; counts = { [found.topic]: Math.min(found.max, 100) }; name = `Remedial ${found.topic}`; }
  });

  async function chooseBank() {
    const wanted = bankId;
    questions = [];
    picked = [];
    counts = {};
    const rows = await api('GET', `/teacher/banks/${wanted}/questions`).catch((e) => { error = e.message; return []; });
    if (wanted === bankId) questions = rows;
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    try {
      const selection = mode === 'manual'
        ? { groupIds: picked }
        : { random: topics.filter((t) => counts[t.topic]).map((t) => ({ topic: t.topic, count: counts[t.topic] })) };
      const res = await api('POST', '/teacher/exams', { name, bankId, classIds, durationMin, graceSec, showScore, ...selection });
      await goto(`/guru/sesi/${res.id}`);
    } catch (err) {
      error = (err as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<h1 class="mb-4 text-xl font-bold">Buat Sesi Ujian</h1>
<form class="max-w-2xl space-y-4" onsubmit={submit}>
  <div class="card grid gap-3 p-4 sm:grid-cols-2">
    <label><span class="label">Nama Ujian</span><input class="input" bind:value={name} required maxlength="100" /></label>
    <label><span class="label">Durasi (menit)</span><input class="input" type="number" min="5" max="240" bind:value={durationMin} required /></label>
    <label class="sm:col-span-2"><span class="label">Bank Soal</span>
      <select class="input" bind:value={bankId} onchange={chooseBank}>
        <option value={0} disabled>Pilih mata pelajaran</option>
        {#each banks as b}<option value={b.id}>{b.name}</option>{/each}
      </select></label>
    <label class="sm:col-span-2"><span class="label">Jeda toleransi keluar layar (detik)</span>
      <input class="input !w-32" type="number" min="5" max="60" bind:value={graceSec} required /></label>
    <label class="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" bind:checked={showScore} /> Tampilkan nilai ke siswa setelah mengumpulkan</label>
    <fieldset class="sm:col-span-2"><legend class="label">Kelas</legend>
      <div class="flex flex-wrap gap-3 text-sm">
        {#each classes as k}<label class="flex items-center gap-2"><input type="checkbox" value={k.id} bind:group={classIds} /> {k.name} ({k.studentCount} siswa)</label>
        {:else}<p class="text-slate-500">Belum ada kelas.</p>{/each}
      </div>
    </fieldset>
  </div>

  {#if bankId}
    <div class="card space-y-3 p-4">
      <div class="flex gap-4 text-sm font-semibold">
        <label class="flex items-center gap-2"><input type="radio" bind:group={mode} value="manual" /> Pilih sendiri</label>
        <label class="flex items-center gap-2"><input type="radio" bind:group={mode} value="random" /> Acak per topik</label>
        <span class="ml-auto">{total} soal dipilih</span>
      </div>
      {#if mode === 'manual'}
        <button type="button" class="text-sm font-semibold text-primary underline" onclick={() => (picked = numbers.map((n) => n.id))}>Pilih semua</button>
        <ul class="max-h-80 space-y-1 overflow-y-auto text-sm">
          {#each numbers as n (n.id)}
            <li><label class="flex gap-2 rounded-lg p-2 hover:bg-slate-50"><input type="checkbox" value={n.id} bind:group={picked} />
              <span class="line-clamp-2">{n.first.text} <span class="text-slate-400">• {n.first.topic}{n.versions > 1 ? ` • ${n.versions} versi` : ''}</span></span></label></li>
          {/each}
        </ul>
      {:else}
        {#each topics as t (t.topic)}
          <label class="flex items-center gap-3 text-sm"><span class="mr-auto">{t.topic} (tersedia {t.max})</span>
            <input class="input !w-24" type="number" min="0" max={t.max} aria-label="Jumlah soal {t.topic}" bind:value={counts[t.topic]} /></label>
        {/each}
      {/if}
      {#if numbers.length < questions.length}
        <p class="rounded-[10px] border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Bank ini berisi {questions.length} soal, tetapi hanya {numbers.length} nomor karena sebagian digabung sebagai versi serupa.
          Untuk memisahkannya, buka <a class="font-semibold underline" href="/guru/bank-soal">Bank Soal</a>.</p>
      {/if}
      {#if !numbers.length}<p class="text-sm text-slate-500">Bank ini belum berisi soal.</p>{/if}
    </div>
  {/if}

  {#if error}<p class="alert" role="alert">{error}</p>{/if}
  <button class="btn-primary" disabled={busy || !bankId || !total || !classIds.length}>Simpan Sesi</button>
</form>
