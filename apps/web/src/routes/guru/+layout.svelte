<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import { api, ApiError } from '#lib/api.ts';

  let { children } = $props();
  let name = $state('');
  let error = $state('');
  const pages: Record<string, string> = { Dashboard: '/guru', 'Sesi Ujian': '/guru/sesi', 'Bank Soal': '/guru/bank-soal', 'Kelas & Siswa': '/guru/kelas', Laporan: '/guru/laporan' };
  const menu = ['Dashboard', 'Bank Soal', 'Sesi Ujian', 'Kelas & Siswa', 'Laporan', 'Pengaturan'];

  async function check() {
    error = '';
    try {
      const me = await api('GET', '/me');
      if (me?.role !== 'teacher') await goto('/');
      else name = me.name;
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) await goto('/');
      else error = (e as Error).message;
    }
  }
  onMount(check);

  async function logout() {
    error = '';
    try {
      await api('POST', '/logout', {});
      await goto('/');
    } catch (e) {
      error = `Belum keluar. ${(e as Error).message}`;
    }
  }
</script>

{#if name}
  <div class="flex min-h-dvh flex-col md:flex-row">
    <aside class="flex flex-col print:hidden border-slate-200 bg-white p-4 md:w-56 md:border-r">
      <p class="mb-4 font-bold text-primary">Smart &amp; Fair CBT</p>
      <nav class="flex flex-wrap gap-1 text-sm md:flex-col">
        {#each menu as item}
          {#if pages[item]}
            <a href={pages[item]} class="rounded-lg px-3 py-2 {(item === 'Sesi Ujian' || item === 'Laporan' ? page.url.pathname.startsWith(pages[item]) : page.url.pathname === pages[item]) ? 'bg-blue-50 font-semibold text-primary' : 'hover:bg-slate-50'}">{item}</a>
          {:else}
            <span class="px-3 py-2 text-slate-400" title="Segera hadir">{item}</span>
          {/if}
        {/each}
      </nav>
      <div class="mt-4 text-sm md:mt-auto">
        <p class="font-semibold">{name}</p>
        <button class="text-slate-500 underline" onclick={logout}>Keluar</button>
        {#if error}<p class="alert mt-2" role="alert">{error}</p>{/if}
      </div>
    </aside>
    <div class="min-w-0 flex-1 p-4 md:p-6">{@render children()}</div>
  </div>
{:else if error}
  <main class="flex min-h-dvh items-center justify-center p-4">
    <div class="card w-full max-w-sm space-y-4 p-6">
      <p class="alert" role="alert">{error}</p>
      <button class="btn-primary w-full" onclick={check}>Coba Lagi</button>
    </div>
  </main>
{/if}
