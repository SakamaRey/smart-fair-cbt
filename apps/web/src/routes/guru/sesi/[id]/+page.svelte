<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import QRCode from 'qrcode';
  import { api } from '#lib/api.ts';
  import { clock, STATUS, type Exam } from '#lib/exam.ts';

  type Detail = Exam & { invited: number; participants: { nis: string; name: string; className: string }[] };
  let exam = $state<Detail>();
  let qr = $state('');
  let remaining = $state(0);
  let error = $state('');
  let busy = $state(false);
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const id = page.params.id;

  async function load() {
    const data: Detail = await api('GET', `/teacher/exams/${id}`);
    remaining = data.endsAt ? Date.parse(data.endsAt) - Date.parse(data.serverNow) : 0;
    if (!qr) qr = await QRCode.toDataURL(`${location.origin}/siswa?kode=${data.code}`, { width: 240, margin: 1 });
    exam = data;
  }
  const refresh = () => load().then(() => (error = ''), (e) => (error = e.message));

  onMount(() => {
    refresh();
    const poll = setInterval(refresh, 4000);
    const tick = setInterval(() => (remaining = Math.max(0, remaining - 1000)), 1000);
    return () => { clearInterval(poll); clearInterval(tick); };
  });

  async function act(action: 'open' | 'start' | 'cancel' | 'end', question?: string) {
    if (question && !confirm(question)) return;
    busy = true;
    try { await api('POST', `/teacher/exams/${id}/${action}`, {}); await refresh(); }
    catch (e) { error = (e as Error).message; }
    finally { busy = false; }
  }
  async function remove() {
    if (!confirm('Hapus sesi ini?')) return;
    try { await api('DELETE', `/teacher/exams/${id}`); await goto('/guru/sesi'); }
    catch (e) { error = (e as Error).message; }
  }
</script>

{#if error}<p class="alert mb-3" role="alert">{error}</p>{/if}
{#if exam}
  <div class="mb-4 flex flex-wrap items-center gap-2">
    <div class="mr-auto">
      <h1 class="text-xl font-bold">{exam.name}</h1>
      <p class="text-sm text-slate-500">{exam.bankName} • {exam.classNames.join(', ')} • {exam.questionCount} soal • {exam.durationMin} menit</p>
    </div>
    <span class="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-primary" data-testid="status">{STATUS[exam.status]}</span>
    {#if exam.status === 'running'}<span class="font-mono text-lg">{clock(remaining)}</span>{/if}
    {#if exam.mine}
      {#if exam.status === 'draft'}
        <button class="btn-outline" onclick={remove}>Hapus</button>
        <button class="btn-primary" onclick={() => act('open')} disabled={busy}>Buka Lobby</button>
      {:else if exam.status === 'open'}
        <button class="btn-outline" onclick={() => act('cancel', 'Tutup sesi tanpa memulai ujian?')}>Batalkan</button>
        <button class="btn-primary" disabled={busy}
          onclick={() => act('start', `${exam!.ready} dari ${exam!.invited} siswa sudah menyimpan soal. Mulai ujian sekarang?`)}>Mulai Ujian</button>
      {:else if exam.status === 'running'}
        <button class="btn-primary" onclick={() => act('end', 'Akhiri ujian untuk semua siswa?')} disabled={busy}>Akhiri Ujian</button>
      {/if}
    {/if}
  </div>
  <div class="grid gap-4 lg:grid-cols-[auto_1fr]">
    <div class="card p-4 text-center">
      <p class="text-sm text-slate-500">Kode Sesi</p>
      <p class="font-mono text-4xl font-bold tracking-widest" data-testid="code">{exam.code}</p>
      <img class="mx-auto mt-3" src={qr} alt="QR Code sesi" width="240" height="240" />
      <p class="mt-2 max-w-60 text-xs text-slate-500">Siswa memindai dengan kamera HP, atau mengetik kode.</p>
      {#if local}<p class="alert mt-2 max-w-60 text-xs">QR ini hanya berfungsi di komputer ini. Buka halaman guru lewat alamat IP komputer (mis. http://192.168.1.10:3000) agar bisa dipindai HP.</p>{/if}
    </div>
    <div class="card overflow-x-auto">
      <p class="p-4 font-bold">Siswa masuk: {exam.joined} / {exam.invited} <span class="ml-3 text-emerald-700">Soal tersimpan: {exam.ready}</span></p>
      <table class="w-full text-left text-sm">
        <tbody>
          {#each exam.participants as p (p.nis)}
            <tr class="border-t border-slate-100"><td class="px-4 py-2 tabular-nums">{p.nis}</td><td class="px-4 py-2 font-semibold">{p.name}</td><td class="px-4 py-2">{p.className}</td></tr>
          {/each}
        </tbody>
      </table>
    </div>
  </div>
{/if}
