/**
 * Memanggil `leave` saat siswa keluar dari layar ujian (pindah aplikasi/tab, jendela lain) dan `back` saat kembali.
 * Browser tidak bisa mencegahnya, hanya mencatat.
 */
export function watchFocus(leave: (unloading?: boolean) => void, back: () => void) {
  // pagehide saat halaman masih terlihat = dimuat ulang atau pindah alamat, bukan pindah aplikasi.
  const pagehide = () => leave(document.visibilityState === 'visible');
  const check = () => (document.visibilityState === 'hidden' || !document.hasFocus() ? leave() : back());
  const later = () => setTimeout(check); // fokus belum pindah saat event blur dipanggil
  const visibility = () => (document.visibilityState === 'hidden' ? leave() : back());
  document.addEventListener('visibilitychange', visibility);
  addEventListener('blur', later);
  addEventListener('focus', back);
  addEventListener('pagehide', pagehide);
  return () => {
    document.removeEventListener('visibilitychange', visibility);
    removeEventListener('blur', later);
    removeEventListener('focus', back);
    removeEventListener('pagehide', pagehide);
  };
}
