<script lang="ts">
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  import { api } from '#lib/api.ts';

  let me = $state<{ name: string; nis: string; className: string }>();

  onMount(async () => {
    try { me = await api('GET', '/student/profile'); }
    catch { await goto('/'); }
  });

  async function logout() {
    await api('POST', '/logout', {});
    await goto('/');
  }
</script>

{#if me}
  <main class="flex min-h-dvh items-center justify-center p-4">
    <div class="card w-full max-w-sm space-y-4 p-6">
      <p class="text-sm text-slate-600">{me.name} • NIS {me.nis} • Kelas {me.className}</p>
      <h1 class="text-xl font-bold">Masukkan Kode Sesi</h1>
      <input class="input" placeholder="Contoh: MTK-8A" disabled aria-label="Kode sesi" />
      <p class="text-sm text-slate-500">Sesi ujian belum tersedia di versi ini.</p>
      <button class="btn-outline w-full" onclick={logout}>Keluar</button>
    </div>
  </main>
{/if}
