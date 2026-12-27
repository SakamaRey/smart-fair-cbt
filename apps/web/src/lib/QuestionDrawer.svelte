<script lang="ts">
  import { api } from '#lib/api.ts';
  import MathText from '#lib/MathText.svelte';
  import { LETTERS, LEVELS, type Question } from '#lib/types.ts';

  type Mode = 'new' | 'edit' | 'version';
  let { mode, source, bankId, bankName, topics, onclose, onsaved }: {
    mode: Mode; source?: Question; bankId: number; bankName: string; topics: string[];
    onclose: () => void; onsaved: () => void;
  } = $props();

  // Komponen dibuat ulang setiap dibuka, jadi nilai awal cukup diambil sekali.
  // svelte-ignore state_referenced_locally
  let form = $state({
    topic: source?.topic ?? '', level: source?.level ?? 'Sedang', text: source?.text ?? '',
    options: source ? [...source.options] : ['', '', '', ''], answer: source?.answer ?? '', image: source?.image ?? null,
  });
  let error = $state('');
  let busy = $state(false);
  const titles = { new: 'Tambah Soal Baru', edit: 'Ubah Soal', version: 'Tambah Versi Serupa' };

  async function uploadImage(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    busy = true;
    error = '';
    const data = new FormData();
    data.set('file', file);
    const res = await fetch('/api/teacher/images', { method: 'POST', body: data }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (res?.ok) form.image = json.image;
    else error = json?.error ?? 'Gambar gagal diunggah.';
    input.value = '';
    busy = false;
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (!form.answer) return void (error = 'Pilih kunci jawaban A-D.');
    busy = true;
    error = '';
    try {
      if (mode === 'edit') await api('PATCH', `/teacher/questions/${source!.id}`, form);
      else if (mode === 'version') await api('POST', `/teacher/questions/${source!.id}/version`, form);
      else await api('POST', `/teacher/banks/${bankId}/questions`, form);
      onsaved();
    } catch (err) {
      error = (err as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<div class="fixed inset-0 z-10 flex justify-end bg-slate-900/40">
  <div class="flex h-full w-full max-w-xl flex-col bg-white" role="dialog" aria-modal="true" aria-label={titles[mode]}>
    <header class="border-b border-slate-200 p-4">
      <h2 class="text-lg font-bold">{titles[mode]}</h2>
      <p class="text-xs text-slate-500">Bank Soal {bankName}{mode === 'version' ? ' • ubah angka, kalimat, atau contohnya; tingkat kesulitan harus setara' : ''}</p>
    </header>
    <form class="flex min-h-0 flex-1 flex-col" onsubmit={save}>
      <div class="flex-1 space-y-4 overflow-y-auto p-4">
        <div class="grid grid-cols-2 gap-3">
          <label><span class="label">Topik / Bab</span><input class="input" list="topics" bind:value={form.topic} required maxlength="100" />
            <datalist id="topics">{#each topics as t}<option value={t}></option>{/each}</datalist></label>
          <label><span class="label">Tingkat Kesulitan</span>
            <select class="input" bind:value={form.level}>{#each LEVELS as l}<option>{l}</option>{/each}</select></label>
        </div>
        <label class="block"><span class="label">Pertanyaan</span>
          <textarea class="input" rows="4" bind:value={form.text} required maxlength="2000"></textarea></label>
        <p class="text-xs text-slate-500">Rumus ditulis di antara tanda $, contoh: $x^2 + \frac&#123;1&#125;&#123;2&#125;$</p>
        {#if form.text.includes('$')}<p class="rounded-lg bg-slate-50 p-3 text-sm"><MathText text={form.text} /></p>{/if}
        <div>
          <label class="btn-outline cursor-pointer">{form.image ? 'Ganti Gambar' : 'Upload Gambar'}
            <input type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" onchange={uploadImage} disabled={busy} /></label>
          {#if form.image}
            <button type="button" class="ml-2 text-sm text-red-700 underline" onclick={() => (form.image = null)}>Hapus gambar</button>
            <img class="mt-2 max-h-48 rounded-lg border border-slate-200" src="/api/images/{form.image}" alt="Gambar soal" />
          {/if}
        </div>
        <fieldset class="space-y-2">
          <legend class="label">Pilihan Jawaban <span class="font-normal text-slate-500">(tandai yang benar)</span></legend>
          {#each LETTERS as letter, i}
            <div class="flex items-center gap-2 rounded-xl border p-2 {form.answer === letter ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200'}">
              <input type="radio" name="answer" value={letter} bind:group={form.answer} aria-label="Kunci {letter}" />
              <span class="w-4 text-sm font-bold">{letter}</span>
              <input class="input" bind:value={form.options[i]} aria-label="Opsi {letter}" required maxlength="500" />
            </div>
          {/each}
        </fieldset>
      </div>
      <footer class="border-t border-slate-200 p-4">
        {#if error}<p class="alert mb-2" role="alert">{error}</p>{/if}
        <div class="flex justify-end gap-2">
          <button type="button" class="btn-outline" onclick={onclose}>Batal</button>
          <button class="btn-primary" disabled={busy}>Simpan ke Bank Soal</button>
        </div>
      </footer>
    </form>
  </div>
</div>
