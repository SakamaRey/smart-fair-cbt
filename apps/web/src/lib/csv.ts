/** Unduh CSV (pemisah ";" dan BOM supaya langsung rapi di Excel berbahasa Indonesia). */
export function downloadCsv(name: string, rows: unknown[][]) {
  const cell = (v: unknown) => {
    let text = String(v ?? '');
    // Bentuk ="007" mempertahankan angka 0 di depan; awalan ' mencegah isian dijalankan sebagai rumus.
    if (/^0\d+$/.test(text)) text = `="${text}"`;
    else if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.map((r) => r.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = `${name.replace(/[^\p{L}\p{N} ._-]/gu, ' ')}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}
