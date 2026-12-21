import { turso, setCors } from "../../lib/turso.js";

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const result = await turso.execute(`
      SELECT
        td.id AS ticket_id,
        td.buku_tamu_id,
        td.nomor_tiket,
        td.status,
        td.petugas,
        td.catatan_internal,
        td.updated_at,
        td.selesai_at,
        bt.created_at,
        bt.nama,
        bt.wa,
        bt.instansi,
        bt.topik,
        bt.detail_layanan,
        bt.kode_booking,
        bt.ambil_sampel,
        bt.pesan,
        bt.email,
        bt.sumber_info
      FROM tiket_dashboard td
      JOIN buku_tamu bt ON bt.id = td.buku_tamu_id
      ORDER BY bt.created_at DESC, td.id DESC
    `);

    return res.status(200).json(result.rows);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}
