<script lang="ts">
  import { goto } from '$app/navigation';
  import { api } from '#lib/api.ts';

  let form = $state({ name: '', email: '', password: '', confirm: '', signupCode: '' });
  let error = $state('');
  let busy = $state(false);

  const fields = [
    ['name', 'Nama Lengkap', 'text'], ['email', 'Email', 'email'], ['password', 'Kata Sandi (minimal 8 karakter)', 'password'],
    ['confirm', 'Konfirmasi Kata Sandi', 'password'], ['signupCode', 'Kode Sekolah', 'password'],
  ] as const;

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = form.password === form.confirm ? '' : 'Konfirmasi kata sandi tidak sama.';
    if (error) return;
    busy = true;
    try {
      await api('POST', '/teacher/register', form);
      await goto('/guru/kelas');
    } catch (err) {
      error = (err as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<main class="flex min-h-dvh items-center justify-center p-4">
  <form class="card w-full max-w-md space-y-3 p-6" onsubmit={submit}>
    <h1 class="text-xl font-bold">Daftar Akun Guru</h1>
    {#each fields as [key, label, type]}
      <label class="block"><span class="label">{label}</span>
        <input class="input" {type} bind:value={form[key]} required /></label>
    {/each}
    {#if error}<p class="alert" role="alert">{error}</p>{/if}
    <button class="btn-primary w-full" disabled={busy}>Buat Akun Guru</button>
    <p class="text-center text-sm">Sudah punya akun? <a class="font-semibold text-primary" href="/">Masuk</a></p>
  </form>
</main>
