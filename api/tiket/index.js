import { turso, setCors } from "../../lib/turso.js";
import { ensureSchema } from "../../lib/schema.js";

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    await ensureSchema();

    // LEFT JOIN supaya entri buku_tamu yang belum punya tiket dashboard
    // tetap muncul di dashboard (sebelumnya INNER JOIN menyembunyikannya).
    // COALESCE menangani perbedaan nama kolom antar versi skema
    // (kontak vs wa, keperluan vs topik, tidak ada pesan -> pakai keperluan).
    const result = await turso.execute(`
      SELECT
        td.id AS ticket_id,
        bt.id AS buku_tamu_id,
        COALESCE(td.nomor_tiket, 'BT-' || bt.id) AS nomor_tiket,
        COALESCE(td.status, 'Menunggu') AS status,
        td.petugas,
        td.catatan_internal,
        td.updated_at,
        td.selesai_at,
        bt.created_at,
        bt.nama,
        COALESCE(bt.wa, bt.kontak) AS wa,
        bt.instansi,
        COALESCE(bt.topik, bt.keperluan) AS topik,
        bt.detail_layanan,
        bt.kode_booking,
        bt.ambil_sampel,
        COALESCE(bt.pesan, bt.keperluan) AS pesan,
        bt.email,
        bt.sumber_info
      FROM buku_tamu bt
      LEFT JOIN tiket_dashboard td ON td.buku_tamu_id = bt.id
      ORDER BY bt.created_at DESC, bt.id DESC
    `);

    return res.status(200).json(result.rows);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}
