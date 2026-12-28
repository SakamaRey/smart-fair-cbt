<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '#lib/api.ts';
  import { STATUS, type Exam } from '#lib/exam.ts';

  let stats = $state<[string, number, string][]>([]);
  let exams = $state<Exam[]>([]);
  let error = $state('');

  onMount(async () => {
    try {
      const [students, banks, list] = await Promise.all([
        api('GET', '/teacher/students'), api('GET', '/teacher/banks'), api('GET', '/teacher/exams'),
      ]);
      exams = list.slice(0, 5);
      stats = [
        ['Siswa', students.length, '/guru/kelas'],
        ['Soal di Bank', banks.reduce((n: number, b: { questionCount: number }) => n + b.questionCount, 0), '/guru/bank-soal'],
        ['Sesi Aktif', list.filter((e: Exam) => e.status === 'open' || e.status === 'running').length, '/guru/sesi'],
      ];
    } catch (e) {
      error = (e as Error).message;
    }
  });
</script>

<div class="mb-4 flex items-center gap-2">
  <h1 class="mr-auto text-xl font-bold">Dashboard</h1>
  <a class="btn-primary" href="/guru/sesi/baru">+ Buat Sesi Ujian</a>
</div>
{#if error}<p class="alert mb-3" role="alert">{error}</p>{/if}
<div class="mb-6 grid gap-3 sm:grid-cols-3">
  {#each stats as [label, value, href]}
    <a class="card p-4" {href}><p class="text-sm text-slate-500">{label}</p><p class="text-2xl font-bold">{value}</p></a>
  {/each}
</div>
<h2 class="mb-2 font-bold">Sesi Terbaru</h2>
<ul class="card divide-y divide-slate-100 text-sm">
  {#each exams as e (e.id)}
    <li><a class="flex flex-wrap gap-2 p-3 hover:bg-slate-50" href="/guru/sesi/{e.id}">
      <span class="mr-auto font-semibold">{e.name}</span><span>{e.classNames.join(', ')}</span><span class="text-slate-500">{STATUS[e.status]}</span></a></li>
  {:else}
    <li class="p-6 text-center text-slate-500">Belum ada sesi ujian.</li>
  {/each}
</ul>
