// Cache status skema per instance serverless.
// Setelah ensureSchema() sukses, query boleh memakai kolom hasil normalisasi
// (mis. bt.kontak). Jika belum, gunakan SQL minimal agar tidak error
// "no such column" saat ALTER TABLE belum sempat dijalankan / gagal.
export const schemaState = {
  ready: false, // true hanya jika buku_tamu & tiket_dashboard sudah dinormalisasi
};
