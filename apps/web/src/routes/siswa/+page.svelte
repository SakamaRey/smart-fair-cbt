<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import { pending } from '#lib/answers.ts';
  import { api, ApiError } from '#lib/api.ts';
  import { packages, type Saved } from '#lib/offline.ts';
  import { lastStudent, pendingCode } from '#lib/pending.ts';

  let me = $state<{ name: string; nis: string; className: string }>();
  let code = $state('');
  let error = $state('');
  let busy = $state(false);
  let unfinished = $state<Saved[]>([]);
  let offline = $state(false);

  onMount(async () => {
    // Kode dari QR disimpan dulu, supaya tidak hilang bila siswa harus masuk dulu.
    const fromQr = page.url.searchParams.get('kode');
    if (fromQr) pendingCode.set(fromQr);
    await check(fromQr);
  });

  async function check(fromQr: string | null = null) {
    try { me = await api('GET', '/student/profile'); code = fromQr ?? pendingCode.get(); offline = false; }
    catch (e) {
      // Hanya "belum masuk" yang melempar ke halaman login. Sinyal putus bukan keluar akun.
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) { await goto('/'); return; }
      offline = true;
    }
    const nis = me?.nis ?? lastStudent.get();
    unfinished = await packages.filter((s) => s.nis === nis && !s.submitted && (!!s.key || pending(s))).toArray().catch(() => []);
  }

  async function join(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    try {
      const { examId } = await api('POST', '/student/exams/join', { code });
      pendingCode.set('');
      await goto(`/siswa/lobby?sesi=${examId}`);
    } catch (err) {
      error = (err as Error).message;
    } finally {
      busy = false;
    }
  }

  async function logout() {
    try { await api('POST', '/logout', {}); lastStudent.set(''); await goto('/'); }
    catch (err) { error = (err as Error).message; }
  }
</script>

{#snippet belum()}
  {#each unfinished as u (u.examId)}
    <a class="alert block font-semibold" href="/siswa/lobby?sesi={u.examId}">"{u.name}" belum dikumpulkan. Ketuk untuk membuka.</a>
  {/each}
{/snippet}

{#if offline}
  <main class="flex min-h-dvh items-center justify-center p-4">
    <div class="card w-full max-w-sm space-y-4 p-6">
      <h1 class="text-xl font-bold">Tidak ada sambungan</h1>
      <p class="text-sm text-slate-600">Akunmu tidak keluar. Dekati sumber Wi-Fi, lalu coba lagi.</p>
      {@render belum()}
      <button class="btn-primary w-full" onclick={() => check()}>Coba Lagi</button>
    </div>
  </main>
{:else if me}
  <main class="flex min-h-dvh items-center justify-center p-4">
    <form class="card w-full max-w-sm space-y-4 p-6" onsubmit={join}>
      <p class="text-sm text-slate-600">{me.name} • NIS {me.nis} • Kelas {me.className}</p>
      {@render belum()}
      <h1 class="text-xl font-bold">Masukkan Kode Sesi</h1>
      <input class="input text-center font-mono text-2xl uppercase tracking-widest" bind:value={code} required maxlength="12"
        aria-label="Kode sesi" autocapitalize="characters" autocomplete="off" />
      {#if error}<p class="alert" role="alert">{error}</p>{/if}
      <button class="btn-primary w-full" disabled={busy}>Masuk Lobby</button>
      <button type="button" class="btn-outline w-full" onclick={logout}>Keluar</button>
    </form>
  </main>
{/if}
