<script lang="ts">
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import { api } from '#lib/api.ts';
  import { downloadCsv } from '#lib/csv.ts';
  import { clock } from '#lib/exam.ts';
  import MathText from '#lib/MathText.svelte';

  type Report = {
    name: string; bankName: string; date: string; kkm: number; classNames: string[];
    summary: { average: number; passed: number; taken: number; absent: number; unsubmitted: number };
    topics: { topic: string; percent: number; questions: number }[];
    items: { id: number; label: string; topic: string; level: string; text: string; options: string[]; answer: string;
      given: number; percent: number; choices: number[]; blank: number; avgSeconds: number | null; flags: ('sulit' | 'pengecoh' | 'kunci')[] }[];
    guessers: { nis: string; name: string; className: string; fast: number; answered: number }[];
    students: { nis: string; name: string; className: string; value: number }[];
  };
  const FLAGS = {
    kunci: { label: 'Cek Kunci', hint: 'Siswa bernilai tinggi justru lebih sering salah.', color: 'bg-red-50 text-red-700' },
    sulit: { label: 'Terlalu Sulit', hint: 'Kurang dari 30% menjawab benar.', color: 'bg-red-50 text-red-700' },
    pengecoh: { label: 'Pengecoh Kuat', hint: 'Satu pilihan salah banyak sekali dipilih.', color: 'bg-amber-100 text-amber-800' },
  };

  const id = page.params.id;
  let report = $state<Report>();
  let kkm = $state(75);
  let className = $state('');
  let allItems = $state(false);
  let error = $state('');

  let latest = 0;
  async function load() {
    const mine = ++latest;
    try {
      const data = await api('GET', `/teacher/exams/${id}/report?kkm=${kkm}${className ? `&class=${encodeURIComponent(className)}` : ''}`);
      if (mine === latest) { report = data; error = ''; }
    } catch (e) { if (mine === latest) error = (e as Error).message; }
  }
  onMount(load);

  const color = (percent: number) => (percent >= 75 ? 'bg-emerald-600' : percent >= 50 ? 'bg-amber-600' : 'bg-red-600');
  const given = $derived(report?.items.filter((i) => i.given) ?? []);
  const flagged = $derived(given.filter((i) => i.flags.length));
  const weakest = $derived(report?.topics.filter((t) => t.percent < 75).toSorted((a, b) => a.percent - b.percent)[0]);

  const csv = () => downloadCsv(`Laporan ${report!.name}`, [
    ['NIS', 'Nama', 'Kelas', 'Nilai', `Tuntas (KKM ${report!.kkm})`],
    ...report!.students.map((s) => [s.nis, s.name, s.className, s.value, s.value >= report!.kkm ? 'Ya' : 'Belum']),
    [], ['Topik', 'Siswa Tuntas (%)'], ...report!.topics.map((t) => [t.topic, t.percent]),
    [], ['No', 'Soal', 'Topik', 'Benar (%)', 'Kunci', 'A', 'B', 'C', 'D', 'Kosong', 'Rata-rata Detik', 'Catatan'],
    ...given.map((i) => [i.label, i.text, i.topic, i.percent, i.answer, ...i.choices, i.blank, i.avgSeconds, i.flags.map((f) => FLAGS[f].label).join(', ')]),
  ]);
</script>

<div class="mb-4 flex flex-wrap items-end gap-3">
  <div class="mr-auto">
    <h1 class="text-xl font-bold">Diagnostik{report ? ` — ${report.name}` : ''}</h1>
    {#if report}<p class="text-sm text-slate-500">{report.bankName} • {new Date(report.date).toLocaleDateString('id-ID', { dateStyle: 'long' })}{className ? ` • Kelas ${className}` : ''}</p>{/if}
  </div>
  <label class="text-sm print:hidden"><span class="label">KKM</span>
    <input class="input !w-20" type="number" min="1" max="100" bind:value={kkm} onchange={load} /></label>
  <label class="text-sm print:hidden"><span class="label">Kelas</span>
    <select class="input !w-32" bind:value={className} onchange={load}>
      <option value="">Semua</option>{#each report?.classNames ?? [] as name}<option>{name}</option>{/each}</select></label>
  <button class="btn-outline print:hidden" onclick={() => print()} disabled={!report}>Unduh PDF</button>
  <button class="btn-primary print:hidden" onclick={csv} disabled={!report}>Ekspor Excel (CSV)</button>
</div>
{#if error}<p class="alert mb-3" role="alert">{error}</p>{/if}

{#if report?.summary.unsubmitted}
  <p class="mb-3 rounded-[10px] border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
    {report.summary.unsubmitted} siswa belum mengumpulkan. Angka di bawah masih bisa berubah bila jawaban mereka menyusul.</p>
{/if}
{#if report && !report.summary.taken}
  <p class="card p-8 text-center text-sm text-slate-500">Belum ada jawaban untuk dianalisis.</p>
{:else if report}
  <div class="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
    <p class="card p-4 text-sm text-slate-500">Rata-rata Nilai<b class="block text-2xl text-slate-900" data-testid="rata">{report.summary.average.toLocaleString('id-ID')}</b></p>
    <p class="card p-4 text-sm text-slate-500">Tuntas KKM<b class="block text-2xl text-emerald-700">{report.summary.passed} / {report.summary.taken} siswa</b>
      {#if report.summary.absent}{report.summary.absent} tidak mengerjakan{/if}</p>
    <p class="card p-4 text-sm text-slate-500">Soal Perlu Ditinjau<b class="block text-2xl text-amber-700">{flagged.length} soal</b></p>
    <p class="card p-4 text-sm text-slate-500">Pola Asal Tebak<b class="block text-2xl text-slate-900">{report.guessers.length} siswa</b></p>
  </div>

  <div class="mb-4 grid gap-4 lg:grid-cols-[2fr_1fr]">
    <section class="card space-y-3 p-4">
      <h2 class="font-bold">Ketuntasan per Topik</h2>
      <p class="text-sm text-slate-500">Persentase siswa yang mencapai KKM {report.kkm}.</p>
      {#each report.topics as t (t.topic)}
        <div>
          <p class="flex justify-between text-sm font-semibold"><span>{t.topic} <span class="font-normal text-slate-400">• {t.questions} soal</span></span><span>{t.percent}% • {t.percent >= 75 ? 'Tuntas' : t.percent >= 50 ? 'Sedang' : 'Perlu Remedial'}</span></p>
          <div class="h-3 overflow-hidden rounded-full bg-slate-100"><div class="h-full {color(t.percent)} [print-color-adjust:exact]" style="width: {t.percent}%"></div></div>
        </div>
      {/each}
    </section>
    <section class="card space-y-3 p-4">
      <h2 class="font-bold">Rekomendasi Tindak Lanjut</h2>
      {#if weakest}
        <p class="rounded-lg bg-blue-50 p-3 text-sm text-primary">{100 - weakest.percent}% siswa belum menguasai topik {weakest.topic}.
          Disarankan penguatan materi pada pertemuan berikutnya.</p>
        <a class="btn-primary w-full print:hidden" href="/guru/sesi/baru?bank={encodeURIComponent(report.bankName)}&topik={encodeURIComponent(weakest.topic)}">Buat Sesi Remedial</a>
      {:else}
        <p class="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Semua topik sudah dikuasai minimal 75% siswa.</p>
      {/if}
      {#if report.guessers.length}
        <h3 class="pt-2 text-sm font-bold">Perlu diajak bicara (banyak menjawab di bawah 5 detik)</h3>
        <ul class="text-sm">{#each report.guessers as g (g.nis)}<li>{g.name} ({g.className}): {g.fast} dari {g.answered} jawaban</li>{/each}</ul>
      {/if}
    </section>
  </div>

  <section class="card p-4">
    <div class="mb-2 flex flex-wrap items-center gap-2">
      <h2 class="mr-auto font-bold">Analisis Butir Soal</h2>
      <label class="flex items-center gap-2 text-sm print:hidden"><input type="checkbox" bind:checked={allItems} /> Tampilkan semua soal</label>
    </div>
    {#if report.summary.taken < 5}<p class="mb-2 text-sm text-slate-500">Soal baru ditandai bila minimal 5 siswa mengerjakannya.</p>{/if}
    <ul class="divide-y divide-slate-100">
      {#each allItems ? given : flagged as i (i.id)}
        <li class="space-y-1 py-3 text-sm">
          <p class="flex flex-wrap items-center gap-2"><b>Soal {i.label}</b><span class="text-slate-500">{i.topic} • {i.level}</span>
            {#each i.flags as f}<span class="rounded-full px-2 py-0.5 text-xs font-semibold {FLAGS[f].color}" title={FLAGS[f].hint}>{FLAGS[f].label}</span>{/each}
            <span class="ml-auto">Benar <b>{i.percent}%</b>{i.avgSeconds === null ? '' : ` • rata-rata ${clock(i.avgSeconds * 1000).slice(3)}`}</span></p>
          <p><MathText text={i.text} /></p>
          <ul class="grid gap-1 sm:grid-cols-2">
            {#each i.options as option, k}
              <li class="rounded-lg px-2 py-1 {i.answer === 'ABCD'[k] ? 'bg-emerald-50 font-semibold text-emerald-800' : ''}">
                {'ABCD'[k]}. <MathText text={option} /> <span class="text-slate-500">— {i.choices[k]} siswa</span></li>
            {/each}
          </ul>
          {#if i.blank}<p class="text-slate-500">Tidak dijawab: {i.blank} siswa</p>{/if}
        </li>
      {:else}
        <li class="py-4 text-center text-sm text-slate-500">Tidak ada soal yang perlu ditinjau.</li>
      {/each}
    </ul>
  </section>
{/if}
