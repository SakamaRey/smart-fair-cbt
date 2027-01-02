<script lang="ts">
  import { goto } from '$app/navigation';
  import { api, ApiError } from '#lib/api.ts';

  let password = $state('');
  let confirm = $state('');
  let error = $state('');
  let busy = $state(false);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = password === confirm ? '' : 'Konfirmasi kata sandi tidak sama.';
    if (error) return;
    busy = true;
    try {
      await api('POST', '/student/change-password', { newPassword: password });
      await goto('/siswa');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) await goto('/');
      error = (err as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<main class="flex min-h-dvh items-center justify-center p-4">
  <form class="card w-full max-w-sm space-y-4 p-6" onsubmit={submit}>
    <h1 class="text-xl font-bold">Ganti Kata Sandi</h1>
    <p class="text-sm text-slate-600">Buat kata sandimu sendiri, minimal 6 karakter dan tidak sama dengan NIS. Jangan beri tahu teman.</p>
    <label class="block"><span class="label">Kata Sandi Baru</span>
      <input class="input" type="password" bind:value={password} minlength="6" required autocomplete="new-password" /></label>
    <label class="block"><span class="label">Ulangi Kata Sandi</span>
      <input class="input" type="password" bind:value={confirm} required autocomplete="new-password" /></label>
    {#if error}<p class="alert" role="alert">{error}</p>{/if}
    <button class="btn-primary w-full" disabled={busy}>Simpan</button>
  </form>
</main>
