import { createClient } from '@libsql/client';

const db = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { topik = '', petugas = '', q = '', limit = 50 } = req.query;
    const conditions = [];
    const args = [];

    if (topik) {
      conditions.push('b.topik = ?');
      args.push(topik);
    }
    if (petugas) {
      if (petugas === 'Belum Di-assign') {
        conditions.push("(t.petugas IS NULL OR t.petugas = '' OR t.petugas = 'Belum Di-assign')");
      } else {
        conditions.push('t.petugas = ?');
        args.push(petugas);
      }
    }
    if (q) {
      const like = `%${q}%`;
      conditions.push('(b.nama LIKE ? OR b.instansi LIKE ? OR b.wa LIKE ? OR b.kode_booking LIKE ? OR t.nomor_tiket LIKE ?)');
      args.push(like, like, like, like, like);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    // 1. Hitung total per status secara cepat via SQL GROUP BY
    const countRes = await db.execute({
      sql: `
        SELECT COALESCE(t.status, 'Belum Di-assign') AS status, COUNT(*) AS total
        FROM buku_tamu b
        LEFT JOIN tiket_dashboard t ON t.buku_tamu_id = b.id
        ${whereClause}
        GROUP BY COALESCE(t.status, 'Belum Di-assign')
      `,
      args,
    });

    const counts = {
      'Belum Di-assign': 0,
      'Menunggu': 0,
      'Diproses': 0,
      'Selesai': 0,
      'Nomor Tidak Ditemukan': 0,
    };
    for (const row of countRes.rows) {
      const st = row.status || 'Belum Di-assign';
      if (counts[st] !== undefined) counts[st] = Number(row.total);
    }

    // 2. Ambil data tiket terbaru (dibatasi limit agar tidak nge-lag)
    const maxLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 10), 200);
    const dataRes = await db.execute({
      sql: `
        SELECT 
          b.id,
          COALESCE(t.nomor_tiket, 'TX-PEND-' || b.id) AS nomor_tiket,
          b.created_at,
          b.nama,
          b.wa,
          b.instansi,
          b.topik,
          b.detail_layanan,
          b.kode_booking,
          b.ambil_sampel,
          b.pesan,
          b.email,
          b.sumber_info,
          COALESCE(t.status, 'Belum Di-assign') AS status,
          COALESCE(t.petugas, 'Belum Di-assign') AS petugas,
          COALESCE(t.catatan_internal, '') AS catatan_internal,
          t.updated_at,
          t.selesai_at
        FROM buku_tamu b
        LEFT JOIN tiket_dashboard t ON t.buku_tamu_id = b.id
        ${whereClause}
        ORDER BY b.id DESC
        LIMIT ?
      `,
      args: [...args, maxLimit],
    });

    res.status(200).json({ ok: true, counts, tickets: dataRes.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
}