<script lang="ts">
  import { onMount } from 'svelte';
  import { readSheet } from 'read-excel-file/browser';
  import { api } from '#lib/api.ts';
  import ImportPreview from '#lib/ImportPreview.svelte';
  import MathText from '#lib/MathText.svelte';
  import QuestionDrawer from '#lib/QuestionDrawer.svelte';
  import { LETTERS, LEVELS, type Question } from '#lib/types.ts';

  type Bank = { id: number; name: string; questionCount: number };

  let banks = $state<Bank[]>([]);
  let bankId = $state(0);
  let questions = $state<Question[]>([]);
  let newBank = $state('');
  let search = $state('');
  let topic = $state('');
  let level = $state('');
  let error = $state('');
  let notice = $state('');
  let busy = $state(false);
  let drawer = $state<{ mode: 'new' | 'edit' | 'version'; source?: Question }>();
  let preview = $state<{ bankId: number; fileName: string; rows: any[]; result: any }>();

  const bank = $derived(banks.find((b) => b.id === bankId));
  const topics = $derived([...new Set(questions.map((q) => q.topic))].sort());
  const versions = $derived(questions.reduce((m, q) => m.set(q.groupId, (m.get(q.groupId) ?? 0) + 1), new Map<string, number>()));
  const numbers = $derived(versions.size);
  const merged = $derived(questions.some((q) => q.mine && versions.get(q.groupId)! > 1));
  const shown = $derived(questions.filter((q) =>
    (!topic || q.topic === topic) && (!level || q.level === level) && `${q.text} ${q.topic}`.toLowerCase().includes(search.toLowerCase())));

  async function load() {
    banks = await api('GET', '/teacher/banks');
    const wanted = bankId;
    const rows = wanted ? await api('GET', `/teacher/banks/${wanted}/questions`) : [];
    if (wanted === bankId) questions = rows; // abaikan jawaban terlambat dari bank sebelumnya
  }

  async function run(action: () => Promise<unknown>, done = '') {
    busy = true;
    error = notice = '';
    try {
      await action();
      await load();
      notice = done;
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }

  onMount(() => { run(async () => {}); });

  function open(id: number) {
    bankId = id;
    questions = [];
    search = topic = level = '';
    run(async () => {});
  }

  const addBank = (e: SubmitEvent) => {
    e.preventDefault();
    run(async () => {
      bankId = (await api('POST', '/teacher/banks', { name: newBank })).id;
      questions = [];
      newBank = search = topic = level = '';
    }, 'Bank soal dibuat.');
  };

  function chooseExcel(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    const target = bankId;
    run(async () => {
      const [header = [], ...data] = await readSheet(file).catch(() => { throw new Error('File harus berformat .xlsx.'); });
      const col = (title: string) => header.findIndex((h) => String(h).trim().toLowerCase() === title);
      const columns = { topic: 'topik', level: 'level', text: 'pertanyaan', a: 'a', b: 'b', c: 'c', d: 'd', answer: 'kunci', group: 'kelompok' };
      const index = Object.entries(columns).map(([key, title]) => [key, col(title)] as const);
      if (index.some(([key, i]) => i < 0 && key !== 'level' && key !== 'group'))
        throw new Error('Judul kolom tidak lengkap. Gunakan template soal.');
      // Nomor baris dicatat sebelum baris kosong dibuang, supaya sama dengan di Excel.
      const rows = data
        .map((r, n) => ({ r, line: n + 2 }))
        .filter(({ r }) => r.some((v) => v !== null && v !== ''))
        .map(({ r, line }) => ({ ...Object.fromEntries(index.map(([key, i]) => [key, r[i] ?? ''])), line }));
      const result = await api('POST', `/teacher/banks/${target}/import`, { rows, dryRun: true });
      preview = { bankId: target, fileName: file.name, rows, result };
    });
  }

  const confirmImport = (separate: boolean) => {
    const { bankId: target, rows, result } = preview!;
    run(async () => {
      await api('POST', `/teacher/banks/${target}/import`, { rows: separate ? rows.map((r) => ({ ...r, group: '' })) : rows });
      preview = undefined;
    }, `${result.valid} soal diimpor.`);
  };

  const ungroup = () =>
    confirm('Pisahkan semua versi serupa milikmu di bank ini? Tiap soal akan menjadi nomor ujian sendiri, termasuk soal yang memang kembar.')
    && run(() => api('POST', `/teacher/banks/${bankId}/ungroup`, {}), 'Soal sudah dipisahkan. Buat sesi ujian baru untuk memakainya.');

  const remove = (q: Question) =>
    confirm('Hapus soal ini?') && run(() => api('DELETE', `/teacher/questions/${q.id}`), 'Soal dihapus.');
</script>

<div class="mb-4 flex flex-wrap items-center gap-2">
  <h1 class="mr-auto text-xl font-bold">Bank Soal{bank ? ` ${bank.name}` : ''}</h1>
  <form class="flex gap-2" onsubmit={addBank}>
    <input class="input !w-48" placeholder="Mata pelajaran baru" aria-label="Mata pelajaran baru" bind:value={newBank} required maxlength="50" />
    <button class="btn-outline" disabled={busy}>+ Buat Bank</button>
  </form>
</div>

<div class="mb-4 flex flex-wrap gap-2">
  {#each banks as b}
    <button class={b.id === bankId ? 'btn-primary' : 'btn-outline'} onclick={() => open(b.id)}>{b.name} ({b.questionCount})</button>
  {/each}
</div>

{#if error}<p class="alert mb-3" role="alert">{error}</p>{/if}
{#if notice}<p class="mb-3 rounded-[10px] border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">{notice}</p>{/if}

{#if !bankId}
  <p class="card p-8 text-center text-sm text-slate-500">
    {banks.length ? 'Pilih bank soal mata pelajaran di atas.' : 'Belum ada bank soal. Buat satu untuk mata pelajaranmu.'}</p>
{:else}
  <div class="mb-3 flex flex-wrap items-center gap-2">
    <input class="input !w-56" placeholder="Cari soal atau topik..." aria-label="Cari soal" bind:value={search} />
    <select class="input !w-44" aria-label="Filter topik" bind:value={topic}><option value="">Semua Topik</option>{#each topics as t}<option>{t}</option>{/each}</select>
    <select class="input !w-36" aria-label="Filter level" bind:value={level}><option value="">Semua Level</option>{#each LEVELS as l}<option>{l}</option>{/each}</select>
    <span class="ml-auto"></span>
    <a class="text-sm font-semibold text-primary underline" href="/template-soal.xlsx" download>Unduh template</a>
    <label class="btn-outline cursor-pointer">Import Excel
      <input type="file" accept=".xlsx" class="sr-only" onchange={chooseExcel} disabled={busy} /></label>
    <button class="btn-primary" onclick={() => (drawer = { mode: 'new' })}>+ Tambah Soal</button>
  </div>

  {#if numbers < questions.length}
    <div class="mb-3 flex flex-wrap items-center gap-3 rounded-[10px] border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <p class="mr-auto"><b>{questions.length} soal = {numbers} nomor ujian.</b> Soal yang digabung sebagai versi serupa hanya keluar satu per siswa.</p>
      {#if merged}<button class="btn-outline" onclick={ungroup} disabled={busy}>Jadikan nomor terpisah</button>{/if}
    </div>
  {/if}

  <ul class="space-y-3">
    {#each shown as q (q.id)}
      <li class="card p-4">
        <p class="mb-2 text-xs text-slate-500">{q.topic} • {q.level}
          {#if versions.get(q.groupId)! > 1}• <span class="font-semibold text-primary">{versions.get(q.groupId)} versi</span>{/if}</p>
        <p class="font-medium"><MathText text={q.text} /></p>
        {#if q.image}<img class="mt-2 max-h-40 rounded-lg" src="/api/images/{q.image}" alt="Gambar soal" loading="lazy" />{/if}
        <ol class="mt-2 grid gap-1 text-sm sm:grid-cols-2">
          {#each q.options as option, i}
            <li class="rounded-lg px-2 py-1 {q.answer === LETTERS[i] ? 'bg-emerald-50 font-semibold text-emerald-800' : ''}">
              {LETTERS[i]}. <MathText text={option} /></li>
          {/each}
        </ol>
        {#if q.mine}
          <div class="mt-2 flex gap-4 text-sm text-primary">
            <button onclick={() => (drawer = { mode: 'edit', source: q })}>Ubah</button>
            <button onclick={() => (drawer = { mode: 'version', source: q })}>Tambah versi serupa</button>
            <button class="text-red-700" onclick={() => remove(q)}>Hapus</button>
          </div>
        {:else}
          <p class="mt-2 text-xs text-slate-400">Dibuat guru lain</p>
        {/if}
      </li>
    {:else}
      <li class="card p-8 text-center text-sm text-slate-500">{questions.length ? 'Tidak ada soal yang cocok.' : 'Belum ada soal di bank ini.'}</li>
    {/each}
  </ul>
{/if}

{#if drawer && bank}
  <QuestionDrawer {...drawer} {bankId} bankName={bank.name} {topics} onclose={() => (drawer = undefined)}
    onsaved={() => { drawer = undefined; run(async () => {}, 'Soal disimpan.'); }} />
{/if}
{#if preview}
  <ImportPreview {...preview} {busy} onconfirm={confirmImport} onclose={() => (preview = undefined)} />
  {#if error}<p class="alert fixed bottom-4 left-4 right-4 z-20" role="alert">{error}</p>{/if}
{/if}
