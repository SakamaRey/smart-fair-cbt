export const pendingCode = {
  get(): string { try { return sessionStorage.getItem('kode') ?? ''; } catch { return ''; } },
  set(value: string) { try { sessionStorage.setItem('kode', value); } catch { /* abaikan */ } },
};
