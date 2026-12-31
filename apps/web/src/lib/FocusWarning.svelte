<script lang="ts">
  let { away, returned, graceSec, now, count, warning, onclose, onack }: {
    away?: { since: number }; returned?: number; graceSec: number; now: number; count: number; warning: string;
    onclose: () => void; onack: () => void;
  } = $props();

  const left = $derived(away && now ? Math.max(0, graceSec - Math.floor((Date.now() - away.since) / 1000)) : 0);
</script>

{#if away || returned !== undefined || warning}
  <!-- Menutupi soal (dan mengaburkannya) selama siswa di luar atau belum menutup peringatan. -->
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-100/80 p-4 backdrop-blur-md">
    <div class="card w-full max-w-md space-y-4 p-6 text-center" role="alertdialog" aria-label="Peringatan pengawasan">
      {#if away}
        <h2 class="text-xl font-bold">Kamu Keluar dari Layar Ujian</h2>
        <p class="font-mono text-4xl font-bold text-amber-700">{left} detik</p>
        <p class="text-sm text-slate-600">Kembali sebelum jeda toleransi habis. Jawabanmu tetap tersimpan.</p>
      {:else if returned !== undefined}
        <h2 class="text-xl font-bold">Kamu Keluar dari Layar Ujian</h2>
        <p class="text-sm text-slate-600">Selama {returned} detik. {returned > graceSec
          ? 'Melewati jeda toleransi, tercatat untuk pengawas.'
          : 'Masih dalam jeda toleransi.'} Jangan panik, jawabanmu tetap tersimpan.</p>
        <p class="rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-800">Keluar ke-{Math.max(1, count)}</p>
        <button class="btn-primary w-full" onclick={onclose}>Kembali ke Ujian</button>
      {:else}
        <h2 class="text-xl font-bold">Peringatan dari Pengawas</h2>
        <p class="text-sm text-slate-600">Tetap di layar ujian dan kerjakan sendiri.</p>
        <button class="btn-primary w-full" onclick={onack}>Mengerti</button>
      {/if}
    </div>
  </div>
{/if}
