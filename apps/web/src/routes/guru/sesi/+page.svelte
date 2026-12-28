<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '#lib/api.ts';
  import { STATUS, type Exam } from '#lib/exam.ts';

  let exams = $state<Exam[]>([]);
  let error = $state('');
  onMount(async () => {
    try { exams = await api('GET', '/teacher/exams'); }
    catch (e) { error = (e as Error).message; }
  });
</script>

<div class="mb-4 flex items-center gap-2">
  <h1 class="mr-auto text-xl font-bold">Sesi Ujian</h1>
  <a class="btn-primary" href="/guru/sesi/baru">+ Buat Sesi Ujian</a>
</div>
{#if error}<p class="alert mb-3" role="alert">{error}</p>{/if}
<div class="card overflow-x-auto">
  <table class="w-full text-left text-sm">
    <thead class="bg-slate-50 text-xs text-slate-500">
      <tr>{#each ['Nama Ujian', 'Mata Pelajaran', 'Kelas', 'Soal', 'Kode', 'Status'] as h}<th class="px-4 py-3">{h}</th>{/each}</tr>
    </thead>
    <tbody>
      {#each exams as e (e.id)}
        <tr class="border-t border-slate-100">
          <td class="px-4 py-3"><a class="font-semibold text-primary underline" href="/guru/sesi/{e.id}">{e.name}</a></td>
          <td class="px-4 py-3">{e.bankName}</td><td class="px-4 py-3">{e.classNames.join(', ')}</td>
          <td class="px-4 py-3">{e.questionCount}</td><td class="px-4 py-3 font-mono">{e.code}</td>
          <td class="px-4 py-3">{STATUS[e.status]}</td>
        </tr>
      {:else}
        <tr><td colspan="6" class="px-4 py-8 text-center text-slate-500">Belum ada sesi ujian.</td></tr>
      {/each}
    </tbody>
  </table>
</div>
