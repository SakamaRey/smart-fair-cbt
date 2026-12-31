<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import QRCode from 'qrcode';
  import { api } from '#lib/api.ts';
  import { clock, STATUS, type Exam } from '#lib/exam.ts';
  import Monitor, { type Participant } from '#lib/Monitor.svelte';

  type Detail = Exam & { invited: number; participants: Participant[] };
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
  const DONE = {
    safe: 'ditandai aman.', warn: 'akan melihat peringatan.',
    late: 'boleh mengirim susulan selama 15 menit. Minta siswa membuka kembali halaman ujiannya.',
  };
  async function onaction(p: Participant, action: keyof typeof DONE) {
    try { await api('POST', `/teacher/exams/${id}/participants/${p.id}/${action}`, {}); await refresh(); alert(`${p.name} ${DONE[action]}`); }
    catch (e) { error = (e as Error).message; }
  }

  function download() {
    // Awalan ' mencegah Excel menjalankan isian yang diawali tanda rumus.
    const cell = (v: unknown) => {
      const text = typeof v === 'object' && v ? (v as { raw: string }).raw : String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&");
      return `"${text.replaceAll('"', '""')}"`;
    };
    const rows = [['NIS', 'Nama', 'Kelas', 'Dijawab', 'Dikumpulkan', 'Benar', 'Jumlah Soal', 'Nilai'],
      // Bentuk ="007" membuat Excel mempertahankan angka 0 di depan.
      ...exam!.participants.map((p) => [/^0\d+$/.test(p.nis) ? { raw: `="${p.nis}"` } : p.nis, p.name, p.className, p.answered, p.submitted ? 'Ya' : 'Belum', p.correct, p.total, p.value])];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.map((r) => r.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `Nilai ${exam!.name.replace(/[^\p{L}\p{N} ._-]/gu, ' ')}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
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
      <div class="flex flex-wrap items-center gap-3 p-4">
        <p class="mr-auto font-bold">Siswa masuk: {exam.joined} / {exam.invited} <span class="ml-3 text-emerald-700">Soal tersimpan: {exam.ready}</span></p>
        {#if exam.mine && (exam.status === 'running' || exam.status === 'ended')}<button class="btn-outline" onclick={download}>Unduh Nilai (CSV)</button>{/if}
      </div>
      <Monitor participants={exam.participants} questionCount={exam.questionCount} graceSec={exam.graceSec}
        ended={exam.status === 'ended'} mine={exam.mine} {onaction} />
    </div>
  </div>
{/if}
