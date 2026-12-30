<script lang="ts">
  type Row = Record<'topic' | 'level' | 'text' | 'a' | 'b' | 'c' | 'd' | 'answer' | 'group', unknown> & { line: number };
  let { fileName, rows, result, busy, onconfirm, onclose }: {
    fileName: string; rows: Row[]; result: { valid: number; errors: { row: number; reason: string }[] };
    busy: boolean; onconfirm: (separate: boolean) => void; onclose: () => void;
  } = $props();

  let onlyBad = $state(false);
  let separate = $state(false);
  const reasons = $derived(new Map(result.errors.map((e) => [e.row, e.reason])));
  // Baris valid dengan isi Kelompok yang sama menjadi satu nomor.
  const numbers = $derived(new Set(rows.filter((r) => !reasons.has(r.line)).map((r) => String(r.group ?? '').trim() || r.line)).size);
  const shown = $derived(rows.filter((r) => !onlyBad || reasons.has(r.line)));
</script>

<div class="fixed inset-0 z-10 flex items-center justify-center bg-slate-900/40 p-4">
  <div class="card flex max-h-full w-full max-w-3xl flex-col" role="dialog" aria-modal="true" aria-label="Pratinjau Import Soal">
    <header class="border-b border-slate-200 p-4">
      <h2 class="font-bold">Pratinjau: {fileName}</h2>
      <p class="mt-1 text-sm"><span class="text-emerald-700">{result.valid} soal valid</span> •
        <span class="text-amber-700">{result.errors.length} perlu diperbaiki</span></p>
      {#if numbers < result.valid}
        <div class="mt-2 rounded-[10px] border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alert">
          <p><b>{result.valid} soal akan menjadi {separate ? result.valid : numbers} nomor ujian.</b>
            Isi kolom Kelompok yang sama berarti soal kembar: tiap siswa hanya mendapat satu di antaranya.</p>
          <label class="mt-1 flex items-center gap-2 font-semibold"><input type="checkbox" bind:checked={separate} /> Abaikan kolom Kelompok (semua soal jadi nomor sendiri)</label>
        </div>
      {/if}
      <label class="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" bind:checked={onlyBad} /> Tampilkan hanya yang bermasalah</label>
    </header>
    <div class="min-h-0 flex-1 overflow-auto">
      <table class="w-full text-left text-sm">
        <thead class="bg-slate-50 text-xs text-slate-500">
          <tr>{#each ['Baris', 'Pertanyaan', 'Topik', 'Kunci', 'Status'] as h}<th class="px-3 py-2">{h}</th>{/each}</tr>
        </thead>
        <tbody>
          {#each shown as r (r.line)}
            <tr class="border-t border-slate-100 {reasons.has(r.line) ? 'bg-amber-50' : ''}">
              <td class="px-3 py-2">{r.line}</td>
              <td class="max-w-xs px-3 py-2"><span class="line-clamp-2">{r.text}</span>
                <span class="text-xs text-slate-500">A. {r.a} • B. {r.b} • C. {r.c} • D. {r.d}</span></td>
              <td class="px-3 py-2">{r.topic}</td>
              <td class="px-3 py-2">{r.answer || '—'}</td>
              <td class="px-3 py-2">{reasons.get(r.line) ?? 'Siap'}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <footer class="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 p-4">
      <p class="mr-auto text-xs text-slate-500">Baris bermasalah tidak diimpor.</p>
      <button class="btn-outline" onclick={onclose}>Batal</button>
      <button class="btn-primary" onclick={() => onconfirm(separate)} disabled={busy || !result.valid}>Impor {result.valid} Soal Valid</button>
    </footer>
  </div>
</div>
