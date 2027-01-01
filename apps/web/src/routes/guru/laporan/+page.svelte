<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '#lib/api.ts';
  import type { Exam } from '#lib/exam.ts';

  let exams = $state<Exam[]>();
  let error = $state('');
  onMount(async () => {
    try { exams = (await api('GET', '/teacher/exams') as Exam[]).filter((e) => e.mine && e.started && e.status === 'ended'); }
    catch (e) { error = (e as Error).message; }
  });
</script>

<h1 class="mb-4 text-xl font-bold">Laporan Diagnostik</h1>
{#if error}<p class="alert" role="alert">{error}</p>{/if}
{#if exams}
  <ul class="max-w-2xl space-y-2">
    {#each exams as e (e.id)}
      <li><a class="card block p-4 hover:border-slate-400" href="/guru/laporan/{e.id}">
        <span class="font-semibold">{e.name}</span>
        <span class="block text-sm text-slate-500">{e.bankName} • {e.classNames.join(', ')} • {e.questionCount} soal</span></a></li>
    {:else}
      <li class="card p-8 text-center text-sm text-slate-500">Belum ada ujianmu yang sudah berakhir.</li>
    {/each}
  </ul>
{/if}
