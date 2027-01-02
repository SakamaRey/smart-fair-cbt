<script lang="ts">
  import { onMount } from 'svelte';
  import { readSheet } from 'read-excel-file/browser';
  import { api } from '#lib/api.ts';

  type Klass = { id: number; name: string; studentCount: number };
  type Student = { id: number; nis: string; name: string; classId: number; className: string; activated: boolean; locked: boolean };

  let classes = $state<Klass[]>([]);
  let students = $state<Student[]>([]);
  let filter = $state(0);
  let search = $state('');
  let error = $state('');
  let notice = $state('');
  let importErrors = $state<{ row: number; reason: string }[]>([]);
  let busy = $state(false);
  let newClass = $state('');
  let form = $state({ id: 0, nis: '', name: '', classId: 0 });
  let editing = $state(false);

  const shown = $derived(students.filter((s) =>
    (!filter || s.classId === filter) && `${s.nis} ${s.name}`.toLowerCase().includes(search.toLowerCase())));

  async function load() {
    [classes, students] = await Promise.all([api('GET', '/teacher/classes'), api('GET', '/teacher/students')]);
  }
  onMount(() => { load().catch((e) => (error = e.message)); });

  async function run(action: () => Promise<unknown>, done = '') {
    busy = true;
    error = notice = '';
    importErrors = [];
    try {
      await action();
      await load();
      notice ||= done;
    } catch (e) {
      error = (e as Error).message;
      await load().catch(() => {}); // server mungkin sudah menyimpan walau jawabannya tidak sampai
    } finally {
      busy = false;
    }
  }

  const addClass = (e: SubmitEvent) => {
    e.preventDefault();
    run(async () => { await api('POST', '/teacher/classes', { name: newClass }); newClass = ''; }, 'Kelas ditambahkan.');
  };

  function edit(s?: Student) {
    form = s ? { id: s.id, nis: s.nis, name: s.name, classId: s.classId } : { id: 0, nis: '', name: '', classId: filter || classes[0]?.id || 0 };
    editing = true;
  }

  const save = (e: SubmitEvent) => {
    e.preventDefault();
    run(async () => {
      if (form.id) await api('PATCH', `/teacher/students/${form.id}`, form);
      else await api('POST', '/teacher/students', form);
      editing = false;
    }, 'Data siswa disimpan.');
  };

  function importExcel(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    run(async () => {
      const [header = [], ...data] = await readSheet(file).catch(() => { throw new Error('File harus berformat .xlsx.'); });
      const col = (title: string) => header.findIndex((h) => String(h).trim().toLowerCase() === title);
      const [nis, name, className] = ['nis', 'nama', 'kelas'].map(col);
      if (nis < 0 || name < 0 || className < 0) throw new Error('Baris pertama harus berisi judul kolom: NIS, Nama, Kelas.');
      const rows = data.map((r) => ({ nis: r[nis] ?? '', /* sengaja mentah: sel angka ditolak server */ name: String(r[name] ?? ''), className: String(r[className] ?? '') }));
      const res = await api('POST', '/teacher/students/import', { rows }, 180_000);
      notice = `${res.imported} siswa diimpor, ${res.errors.length} baris ditolak.`;
      importErrors = res.errors;
    });
  }

  const resetPassword = (s: Student) =>
    confirm(`Reset kata sandi ${s.name} menjadi NIS?`) && run(() => api('POST', `/teacher/students/${s.id}/reset-password`, {}), 'Kata sandi direset ke NIS.');
  const resetSession = (s: Student) =>
    confirm(`Reset sesi ${s.name}? Jawaban yang belum tersinkron di perangkat lama bisa hilang.`) &&
    run(() => api('POST', `/teacher/students/${s.id}/reset-session`, {}), 'Sesi direset. Siswa bisa masuk dari perangkat lain.');
  const remove = (s: Student) =>
    confirm(`Hapus ${s.name}?`) && run(() => api('DELETE', `/teacher/students/${s.id}`), 'Siswa dihapus.');
</script>

<div class="mb-4 flex flex-wrap items-center gap-2">
  <h1 class="mr-auto text-xl font-bold">Kelas &amp; Daftar Siswa</h1>
  <input class="input !w-56" placeholder="Cari nama atau NIS..." aria-label="Cari siswa" bind:value={search} />
  <label class="btn-outline cursor-pointer">Import Excel Siswa
    <input type="file" accept=".xlsx" class="sr-only" onchange={importExcel} disabled={busy} /></label>
  <button class="btn-primary" onclick={() => edit()} disabled={!classes.length}>+ Tambah Siswa</button>
</div>
<p class="mb-4 text-xs text-slate-500">Excel berkolom NIS, Nama, Kelas. Kolom NIS harus berformat Teks. <a class="font-semibold text-primary underline" href="/template-siswa.xlsx" download>Unduh template</a></p>

{#if error}<p class="alert mb-3" role="alert">{error}</p>{/if}
{#if notice}<p class="mb-3 rounded-[10px] border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">{notice}</p>{/if}
{#if importErrors.length}
  <ul class="alert mb-3 max-h-40 overflow-auto">
    {#each importErrors as e}<li>Baris {e.row}: {e.reason}</li>{/each}
  </ul>
{/if}

<div class="mb-3 flex flex-wrap items-center gap-2">
  <button class={filter === 0 ? 'btn-primary' : 'btn-outline'} onclick={() => (filter = 0)}>Semua Kelas</button>
  {#each classes as k}
    <button class={filter === k.id ? 'btn-primary' : 'btn-outline'} onclick={() => (filter = k.id)}>Kelas {k.name} ({k.studentCount})</button>
  {/each}
  <form class="ml-auto flex gap-2" onsubmit={addClass}>
    <input class="input !w-28" placeholder="Mis. 8A" aria-label="Nama kelas baru" bind:value={newClass} required maxlength="20" />
    <button class="btn-outline" disabled={busy}>+ Kelas Baru</button>
  </form>
</div>

{#if editing}
  <form class="card mb-3 flex flex-wrap items-end gap-3 p-4" onsubmit={save}>
    <label><span class="label">NIS</span><input class="input" bind:value={form.nis} required inputmode="numeric" pattern="[0-9]+" disabled={!!form.id} /></label>
    <label><span class="label">Nama Siswa</span><input class="input" bind:value={form.name} required /></label>
    <label><span class="label">Kelas</span>
      <select class="input" bind:value={form.classId}>{#each classes as k}<option value={k.id}>{k.name}</option>{/each}</select></label>
    <button class="btn-primary" disabled={busy}>Simpan</button>
    <button type="button" class="btn-outline" onclick={() => (editing = false)}>Batal</button>
  </form>
{/if}

<div class="card overflow-x-auto">
  <table class="w-full text-left text-sm">
    <thead class="bg-slate-50 text-xs text-slate-500">
      <tr>{#each ['NIS', 'Nama Lengkap', 'Kelas', 'Status', 'Aksi'] as h}<th class="px-4 py-3">{h}</th>{/each}</tr>
    </thead>
    <tbody>
      {#each shown as s (s.id)}
        <tr class="border-t border-slate-100">
          <td class="px-4 py-3 tabular-nums">{s.nis}</td>
          <td class="px-4 py-3 font-semibold">{s.name}</td>
          <td class="px-4 py-3">{s.className}</td>
          <td class="px-4 py-3">
            {#if s.locked}<span class="text-amber-700">Terkunci</span>
            {:else if s.activated}<span class="text-emerald-700">Sudah aktivasi</span>
            {:else}<span class="text-slate-500">Belum aktivasi</span>{/if}
          </td>
          <td class="space-x-3 whitespace-nowrap px-4 py-3 text-primary">
            <button onclick={() => edit(s)}>Ubah</button>
            <button onclick={() => resetPassword(s)}>Reset Sandi</button>
            <button onclick={() => resetSession(s)}>Reset Sesi</button>
            <button class="text-red-700" onclick={() => remove(s)}>Hapus</button>
          </td>
        </tr>
      {:else}
        <tr><td colspan="5" class="px-4 py-8 text-center text-slate-500">Belum ada siswa. Buat kelas, lalu tambah atau impor siswa.</td></tr>
      {/each}
    </tbody>
  </table>
</div>
