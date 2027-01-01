<script lang="ts">
  import { untrack } from 'svelte';
  import type { Question } from './answers.ts';
  import { clock } from './exam.ts';
  import MathText from './MathText.svelte';
  import type { Saved } from './offline.ts';

  let { saved, questions, online, notice, now, onanswer, onsubmit }: {
    saved: Saved; questions: Question[]; online: boolean; notice: string; now: number;
    onanswer: (q: number, patch: { c?: number; doubt?: boolean }) => void; onsubmit: () => void;
  } = $props();

  let index = $state(0);
  let nav = $state(false);
  let confirming = $state(false);
  let zoom = $state('');

  // Lama tiap soal tampil, untuk laporan guru. Tidak dihitung saat di luar layar atau di halaman konfirmasi.
  $effect(() => {
    const id = q.id;
    // Soal yang sempat tampil tercatat walau cuma sekejap: tebakan tercepat justru yang dicari.
    const add = (seconds: number) => {
      saved.times ??= {};
      const times = saved.times; // dibaca ulang: hasil `??=` bukan proxy reaktif
      times[id] = (times[id] ?? 0) + seconds;
    };
    untrack(() => add(0));
    const timer = setInterval(() => {
      if (!confirming && !document.querySelector('[role=alertdialog]') && document.visibilityState !== 'hidden' && document.hasFocus()) add(0.25);
    }, 250);
    return () => clearInterval(timer);
  });

  const q = $derived(questions[index]);
  const current = $derived(saved.answers?.[q.id]);
  const states = $derived(questions.map((x) => {
    const a = saved.answers?.[x.id];
    return a?.doubt ? 'doubt' : a?.c != null ? 'done' : 'empty';
  }));
  const count = $derived({
    done: states.filter((s) => s === 'done').length,
    doubt: states.filter((s) => s === 'doubt').length,
    empty: states.filter((s) => s === 'empty').length,
  });
  const answered = $derived(questions.filter((x) => saved.answers?.[x.id]?.c != null).length);
  const waiting = $derived(Object.values(saved.answers ?? {}).some((a) => !a.sent));
  const left = $derived(Math.max(0, saved.deadline! - now));
  const mark = $derived(`${saved.student?.name ?? ''} • ${saved.nis} • ${saved.student?.className ?? ''} • ${new Date(now).toTimeString().slice(0, 5)}`);

  const colors = { done: 'bg-primary text-white', doubt: 'bg-amber-100 text-amber-800 border-amber-400', empty: 'bg-slate-100 text-slate-500' };

  function go(i: number) {
    index = Math.min(questions.length - 1, Math.max(0, i));
    nav = false;
    scrollTo(0, 0);
  }
</script>

{#snippet grid()}
  <div class="grid grid-cols-5 gap-2">
    {#each states as s, i}
      <button class="rounded-lg border border-transparent py-2 text-sm font-semibold {colors[s as keyof typeof colors]} {i === index ? 'ring-2 ring-primary ring-offset-2' : ''}"
        aria-label="Soal nomor {i + 1}" aria-current={i === index} onclick={() => go(i)}>{i + 1}</button>
    {/each}
  </div>
  <p class="mt-3 text-xs text-slate-500">Biru: dijawab • Kuning: ragu-ragu • Abu: belum</p>
  <button class="btn-primary mt-3 w-full" onclick={() => { nav = false; confirming = true; }}>Kumpulkan Ujian</button>
{/snippet}

<header class="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-3">
  <h1 class="mr-auto font-bold">{saved.name}</h1>
  <span class="rounded-full px-3 py-1 text-xs font-semibold {online ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-100 text-amber-800'}" data-testid="koneksi">
    {online ? 'Tersambung' : 'Offline • Tersimpan di perangkat'}</span>
  <span class="rounded-lg bg-slate-100 px-3 py-1 font-mono font-bold {left < 300_000 ? 'text-red-700' : ''}" data-testid="waktu">{clock(left)}</span>
  <span class="text-xs font-semibold text-slate-600">{saved.student?.name}</span>
</header>

{#if notice}<p class="alert mx-4 mt-3" role="alert">{notice}</p>{/if}

{#if confirming}
  <main class="mx-auto max-w-md p-4">
    <div class="card space-y-4 p-6 text-center">
      <h2 class="text-xl font-bold">Periksa Sebelum Mengumpulkan</h2>
      <div class="grid grid-cols-3 gap-2 text-sm">
        <p class="rounded-lg bg-blue-50 p-3"><b class="block text-xl">{count.done}</b>Dijawab</p>
        <p class="rounded-lg bg-amber-100 p-3"><b class="block text-xl">{count.doubt}</b>Ragu-ragu</p>
        <p class="rounded-lg bg-slate-100 p-3"><b class="block text-xl">{count.empty}</b>Belum Dijawab</p>
      </div>
      <p class="text-sm text-slate-600">{waiting ? 'Sebagian jawaban belum terkirim, masih tersimpan di perangkat.' : 'Semua jawaban sudah terkirim ke server.'}
        Setelah dikumpulkan, jawaban tidak bisa diubah.</p>
      <button class="btn-outline w-full" onclick={() => (confirming = false)}>Kembali Periksa Soal</button>
      <button class="btn-primary w-full" onclick={onsubmit}>Kumpulkan Sekarang</button>
    </div>
  </main>
{:else}
  <main class="mx-auto flex max-w-6xl select-none items-start gap-6 p-4 pb-24 lg:pb-4"
    oncontextmenu={(e) => e.preventDefault()} oncopy={(e) => e.preventDefault()}>
    <section class="card min-w-0 flex-1 space-y-4 p-5">
      <p class="border-b border-slate-100 pb-3 text-sm font-semibold text-primary">Soal No. {index + 1} dari {questions.length}{q.topic ? ` • Topik: ${q.topic}` : ''}</p>
      <div class="text-lg"><MathText text={q.text} /></div>
      {#if q.image}
        <button class="block" onclick={() => (zoom = q.image!)} aria-label="Perbesar gambar">
          <img class="max-h-72 rounded-lg border border-slate-200" src={q.image} alt="Gambar soal" /></button>
      {/if}
      {#each q.options as option, i (`${q.id}-${i}`)}
        <button class="flex w-full items-center gap-4 rounded-xl border-2 p-4 text-left {current?.c === i ? 'border-primary bg-blue-50' : 'border-slate-200'}"
          aria-pressed={current?.c === i} onclick={() => onanswer(q.id, { c: i })}>
          <span class="flex size-9 shrink-0 items-center justify-center rounded-full font-bold {current?.c === i ? 'bg-primary text-white' : 'bg-slate-100'}">{'ABCD'[i]}</span>
          <span class="min-w-0"><MathText text={option} /></span>
        </button>
      {/each}
      <div class="flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <label class="btn shrink-0 border-2 border-amber-400 text-amber-800">
          <input type="checkbox" checked={current?.doubt ?? false} onchange={(e) => onanswer(q.id, { doubt: e.currentTarget.checked })} /> Ragu-ragu</label>
        <span class="text-xs text-slate-500" data-testid="kirim">{waiting ? 'Tersimpan di perangkat, menunggu terkirim' : 'Tersimpan otomatis'}</span>
      </div>
      <div class="hidden justify-between lg:flex">
        <button class="btn-outline" onclick={() => go(index - 1)} disabled={!index}>Sebelumnya</button>
        <button class="btn-primary" onclick={() => go(index + 1)} disabled={index === questions.length - 1}>Berikutnya</button>
      </div>
    </section>
    <aside class="card hidden w-72 shrink-0 p-4 lg:block">
      <p class="mb-3 flex justify-between text-sm font-bold">Navigasi Soal <span class="font-normal text-slate-500">{answered} / {questions.length} dijawab</span></p>
      {@render grid()}
    </aside>
  </main>

  <nav class="fixed inset-x-0 bottom-0 z-10 grid grid-cols-3 gap-2 border-t border-slate-200 bg-white p-3 lg:hidden">
    <button class="btn-outline" onclick={() => go(index - 1)} disabled={!index}>Sebelumnya</button>
    <button class="btn-outline" onclick={() => (nav = !nav)}>Navigasi Soal</button>
    <button class="btn-primary" onclick={() => go(index + 1)} disabled={index === questions.length - 1}>Berikutnya</button>
  </nav>
  {#if nav}
    <div class="card fixed inset-x-2 bottom-20 z-10 max-h-[70dvh] overflow-y-auto p-4 shadow-xl lg:hidden">{@render grid()}</div>
  {/if}
{/if}

<!-- Tanda air: bila layar difoto, pemiliknya ketahuan. Tidak menghalangi sentuhan. -->
<div class="watermark" aria-hidden="true">
  <div>{#each { length: 40 } as _}<span>{mark}</span>{/each}</div>
</div>

{#if zoom}
  <button class="fixed inset-0 z-30 overflow-auto bg-black/90 p-2" onclick={() => (zoom = '')} aria-label="Tutup gambar">
    <img class="m-auto min-w-full" src={zoom} alt="Gambar soal diperbesar" /></button>
{/if}

<style>
  .watermark { position: fixed; inset: 0; z-index: 40; overflow: hidden; pointer-events: none; user-select: none; }
  .watermark div {
    position: absolute; inset: -50%; display: flex; flex-wrap: wrap; align-content: space-around; justify-content: space-around;
    gap: 5rem 3rem; font-size: 0.8rem; color: rgb(15 23 42 / 0.08); animation: drift 30s linear infinite alternate;
  }
  .watermark span { transform: rotate(-20deg); white-space: nowrap; }
  @keyframes drift { to { transform: translate(8rem, 5rem); } }
</style>
