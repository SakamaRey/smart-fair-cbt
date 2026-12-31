<script lang="ts">
  import { clock } from './exam.ts';

  export type Participant = {
    id: number; nis: string; name: string; className: string; answered: number; submitted: boolean;
    online: boolean; device: string; value?: number; correct?: number; total?: number;
    events?: { id: string; at: string; seconds: number }[];
    integrity?: { score: number; level: 'aman' | 'cek' | 'risiko'; leaves: number };
  };
  let { participants, questionCount, graceSec, ended, mine, onaction }: {
    participants: Participant[]; questionCount: number; graceSec: number; ended: boolean; mine: boolean;
    onaction: (p: Participant, action: 'safe' | 'warn' | 'late') => void;
  } = $props();

  const LEVELS = {
    risiko: { label: 'Risiko Tinggi', color: 'bg-red-50 text-red-700' },
    cek: { label: 'Perlu Dicek', color: 'bg-amber-100 text-amber-800' },
    aman: { label: 'Aman', color: 'bg-emerald-50 text-emerald-800' },
  } as const;
  type Filter = '' | keyof typeof LEVELS | 'offline';

  let filter = $state<Filter>('');
  let search = $state('');
  let selectedId = $state(0);

  const count = (level: string) => participants.filter((p) => p.integrity?.level === level).length;
  const offline = (p: Participant) => !p.online && !p.submitted;
  const watched = $derived(participants.some((p) => p.integrity));
  // Yang paling perlu perhatian di atas.
  const shown = $derived(participants
    .filter((p) => (!filter || (filter === 'offline' ? offline(p) : p.integrity?.level === filter))
      && `${p.name} ${p.nis}`.toLowerCase().includes(search.toLowerCase()))
    .toSorted((a, b) => (a.integrity?.score ?? 100) - (b.integrity?.score ?? 100)));
  const selected = $derived(participants.find((p) => p.id === selectedId));
  const hour = (at: string) => new Date(at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
</script>

{#if watched}
  <div class="grid grid-cols-3 gap-2 p-4 pt-0 text-sm">
    {#each ['aman', 'cek', 'risiko'] as const as level}
      <p class="rounded-lg p-3 {LEVELS[level].color}">{LEVELS[level].label}<b class="block text-xl">{count(level)} siswa</b></p>
    {/each}
  </div>
{/if}
<div class="flex flex-wrap items-center gap-2 px-4 pb-3">
  {#each [['', 'Semua'], ...(watched ? [['risiko', 'Risiko Tinggi'], ['cek', 'Perlu Dicek'], ['aman', 'Aman']] : []), ['offline', 'Offline']] as [key, label]}
    <button class="rounded-full px-3 py-1 text-xs font-semibold {filter === key ? 'bg-primary text-white' : 'bg-slate-100'}"
      aria-pressed={filter === key} onclick={() => (filter = key as Filter)}>{label}</button>
  {/each}
  <input class="input ml-auto !w-56" placeholder="Cari nama siswa..." aria-label="Cari siswa" bind:value={search} />
</div>

{#if selected}
  <section class="m-4 space-y-3 rounded-xl border border-slate-200 p-4" aria-label="Rincian siswa">
    <div class="flex flex-wrap items-center gap-2">
      <h2 class="font-bold">{selected.name}</h2>
      {#if selected.integrity}<span class="rounded-full px-2 py-0.5 text-xs font-semibold {LEVELS[selected.integrity.level].color}">
        {LEVELS[selected.integrity.level].label} • Skor {selected.integrity.score}</span>{/if}
      <span class="text-xs text-slate-500">{selected.device}</span>
      <button class="ml-auto text-sm text-primary underline" onclick={() => (selectedId = 0)}>Tutup</button>
    </div>
    <progress class="w-full" max={questionCount} value={selected.answered}></progress>
    {#if selected.events}
      <ul class="max-h-48 space-y-1 overflow-y-auto text-sm">
        {#each selected.events.toSorted((a, b) => a.at.localeCompare(b.at)) as e (e.id)}
          <li><span class="tabular-nums text-slate-500">{hour(e.at)}</span> Keluar layar ujian selama {e.seconds >= 60 ? clock(e.seconds * 1000) : `${e.seconds} detik`}
            {#if e.seconds > graceSec}<span class="font-semibold text-red-700">(lewat toleransi)</span>{/if}</li>
        {:else}<li class="text-slate-500">Belum pernah keluar dari layar ujian.</li>{/each}
      </ul>
    {/if}
    {#if mine}
      <div class="flex gap-2">
        <button class="btn-outline" onclick={() => onaction(selected!, 'safe')}>Tandai Aman</button>
        {#if !selected.submitted && !ended}<button class="btn-primary" onclick={() => onaction(selected!, 'warn')}>Kirim Peringatan</button>{/if}
      </div>
    {/if}
  </section>
{/if}

<table class="w-full text-left text-sm">
  <thead class="text-xs text-slate-500"><tr>{#each ['NIS', 'Nama', 'Kelas', 'Dijawab', 'Status', 'Pengawasan', 'Nilai'] as h}<th class="px-4 py-2">{h}</th>{/each}</tr></thead>
  <tbody>
    {#each shown as p (p.id)}
      <tr class="border-t border-slate-100 {p.id === selectedId ? 'bg-blue-50' : ''}">
        <td class="px-4 py-2 tabular-nums">{p.nis}</td>
        <td class="px-4 py-2"><button class="text-left font-semibold text-primary" onclick={() => (selectedId = p.id)}>{p.name}</button></td>
        <td class="px-4 py-2">{p.className}</td>
        <td class="px-4 py-2 tabular-nums">{p.answered} / {questionCount}</td>
        <td class="px-4 py-2">{p.submitted ? 'Dikumpulkan' : 'Belum'}
          {#if !p.submitted && !ended}<span class="block text-xs {p.online ? 'text-emerald-700' : 'text-amber-700'}">{p.online ? 'Online' : 'Offline'}</span>{/if}
          {#if mine && !p.submitted && ended}<button class="ml-2 font-semibold text-primary underline" onclick={() => onaction(p, 'late')}>Izinkan susulan</button>{/if}</td>
        <td class="px-4 py-2">{#if p.integrity}<span class="whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold {LEVELS[p.integrity.level].color}">
          {p.integrity.score} • {LEVELS[p.integrity.level].label}</span>{:else}-{/if}</td>
        <td class="px-4 py-2 font-bold tabular-nums">{p.value ?? '-'}</td>
      </tr>
    {/each}
  </tbody>
</table>
