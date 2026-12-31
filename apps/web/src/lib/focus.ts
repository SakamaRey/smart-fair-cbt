/**
 * Memanggil `leave` saat siswa keluar dari layar ujian (pindah aplikasi/tab, jendela lain) dan `back` saat kembali.
 * Browser tidak bisa mencegahnya, hanya mencatat.
 */
export function watchFocus(leave: () => void, back: () => void) {
  const check = () => (document.visibilityState === 'hidden' || !document.hasFocus() ? leave() : back());
  const later = () => setTimeout(check); // fokus belum pindah saat event blur dipanggil
  const visibility = () => (document.visibilityState === 'hidden' ? leave() : back());
  document.addEventListener('visibilitychange', visibility);
  addEventListener('blur', later);
  addEventListener('focus', back);
  addEventListener('pagehide', leave);
  return () => {
    document.removeEventListener('visibilitychange', visibility);
    removeEventListener('blur', later);
    removeEventListener('focus', back);
    removeEventListener('pagehide', leave);
  };
}
