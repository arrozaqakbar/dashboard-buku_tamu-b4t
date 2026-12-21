import { turso, setCors } from "../../lib/turso.js";
import { ensureSchema, buildDashboardSelect } from "../../lib/schema.js";

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    // ensureSchema dinormalisasi sekuatnya; jika sebagian gagal,
    // buildDashboardSelect otomatis hanya memakai kolom yang benar-benar
    // ada sehingga tidak memicu error "no such column".
    let schemaOk = true;
    try {
      await ensureSchema();
    } catch (schemaErr) {
      schemaOk = false;
      console.error("ensureSchema failed, using minimal query:", schemaErr.message);
    }

    let result;
    try {
      result = await turso.execute(buildDashboardSelect());
    } catch (queryErr) {
      // Jaring pengaman terakhir: jika query dinamis tetap gagal, jalankan
      // SELECT minimal yang hanya menyentuh kolom inti buku_tamu.
      console.error("dashboard query failed, using minimal:", queryErr.message);
      result = await turso.execute(
        `SELECT NULL AS ticket_id, id AS buku_tamu_id, 'BT-' || id AS nomor_tiket,
                'Menunggu' AS status, NULL AS petugas, NULL AS catatan_internal,
                NULL AS updated_at, NULL AS selesai_at, created_at, nama,
                NULL AS wa, instansi, keperluan AS topik, NULL AS detail_layanan,
                NULL AS kode_booking, NULL AS ambil_sampel, keperluan AS pesan,
                NULL AS email, NULL AS sumber_info
         FROM buku_tamu ORDER BY created_at DESC, id DESC`
      );
    }

    return res.status(200).json({
      rows: result.rows,
      meta: { schemaNormalized: schemaOk },
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}
