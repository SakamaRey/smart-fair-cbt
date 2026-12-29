<script lang="ts">
  import { goto } from '$app/navigation';
  import { api, deviceId } from '#lib/api.ts';
  import { lastStudent } from '#lib/pending.ts';

  let role = $state<'siswa' | 'guru'>('siswa');
  let username = $state('');
  let password = $state('');
  let error = $state('');
  let busy = $state(false);

  function pick(next: 'siswa' | 'guru') {
    role = next;
    username = password = error = '';
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    try {
      if (role === 'siswa') {
        const res = await api('POST', '/student/login', { nis: username, password, deviceId: deviceId() });
        lastStudent.set(username.trim()); // ganti pemilik HP bersama sejak saat masuk
        await goto(res.mustChangePassword ? '/ganti-sandi' : '/siswa');
      } else {
        await api('POST', '/teacher/login', { email: username, password });
        await goto('/guru');
      }
    } catch (err) {
      error = (err as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<main class="flex min-h-dvh items-center justify-center p-4">
  <div class="card grid w-full max-w-3xl overflow-hidden md:grid-cols-2">
    <section class="bg-blue-50 p-5 md:p-8">
      <p class="font-bold text-primary">SMP Smart &amp; Fair CBT</p>
      <h1 class="mt-1 text-sm text-slate-600 md:mt-6 md:text-2xl md:font-bold md:text-slate-900">Ujian Adil, Ringan, &amp; Tahan Sinyal</h1>
    </section>
    <section class="p-5 md:p-8">
      <div class="mb-4 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
        {#each ['siswa', 'guru'] as const as r}
          <button type="button" class="rounded-lg py-2 capitalize {role === r ? 'bg-white text-primary shadow-sm' : 'text-slate-600'}"
            aria-pressed={role === r} onclick={() => pick(r)}>{r}</button>
        {/each}
      </div>
      <form class="space-y-4" onsubmit={submit}>
        <label class="block"><span class="label">{role === 'siswa' ? 'NIS' : 'Email'}</span>
          <input class="input" bind:value={username} required type={role === 'siswa' ? 'text' : 'email'}
            inputmode={role === 'siswa' ? 'numeric' : 'email'} autocomplete="username" /></label>
        <label class="block"><span class="label">Kata Sandi</span>
          <input class="input" type="password" bind:value={password} required autocomplete="current-password" /></label>
        {#if role === 'siswa'}<p class="text-xs text-slate-500">Masuk pertama kali? Kata sandimu sama dengan NIS.</p>{/if}
        {#if error}<p class="alert" role="alert">{error}</p>{/if}
        <button class="btn-primary w-full" disabled={busy}>Masuk</button>
      </form>
      {#if role === 'guru'}
        <p class="mt-4 text-center text-sm">Belum punya akun? <a class="font-semibold text-primary" href="/daftar-guru">Daftar</a></p>
      {/if}
    </section>
  </div>
</main>
