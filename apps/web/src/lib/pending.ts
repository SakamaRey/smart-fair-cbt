export const pendingCode = {
  get(): string { try { return sessionStorage.getItem('kode') ?? ''; } catch { return ''; } },
  set(value: string) { try { sessionStorage.setItem('kode', value); } catch { /* abaikan */ } },
};

/** NIS siswa yang terakhir masuk di perangkat ini, untuk membuka paket yang benar saat offline. */
export const lastStudent = {
  get(): string { try { return localStorage.getItem('nis') ?? ''; } catch { return ''; } },
  set(nis: string) { try { localStorage.setItem('nis', nis); } catch { /* abaikan */ } },
};
