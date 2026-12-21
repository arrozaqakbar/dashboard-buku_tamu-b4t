import { createClient } from '@libsql/client';

const db = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    let { buku_tamu_id, status, petugas, catatan_internal } = req.body || {};
    if (!buku_tamu_id) return res.status(400).json({ ok: false, error: 'buku_tamu_id wajib diisi' });

    const isAssigned = petugas && petugas !== 'Belum Di-assign';

    // Logika otomatis:
    // 1. Jika di-assign ke petugas tapi status masih 'Belum Di-assign' -> ubah ke 'Menunggu'
    if (isAssigned && status === 'Belum Di-assign') {
      status = 'Menunggu';
    }
    // 2. Jika petugas dikembalikan ke 'Belum Di-assign' -> status kembali 'Belum Di-assign'
    if (!isAssigned) {
      status = 'Belum Di-assign';
      petugas = 'Belum Di-assign';
    }

    await db.execute({
      sql: `
        INSERT INTO tiket_dashboard (buku_tamu_id, status, petugas, catatan_internal, updated_at, selesai_at)
        VALUES (
          ?, ?, ?, ?,
          datetime('now', '+7 hours'),
          CASE WHEN ? = 'Selesai' THEN datetime('now', '+7 hours') ELSE NULL END
        )
        ON CONFLICT(buku_tamu_id) DO UPDATE SET
          status = excluded.status,
          petugas = excluded.petugas,
          catatan_internal = excluded.catatan_internal,
          updated_at = datetime('now', '+7 hours'),
          selesai_at = CASE WHEN excluded.status = 'Selesai' THEN datetime('now', '+7 hours') ELSE tiket_dashboard.selesai_at END
      `,
      args: [buku_tamu_id, status, petugas, catatan_internal || '', status],
    });

    res.status(200).json({ ok: true, status, petugas });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
}