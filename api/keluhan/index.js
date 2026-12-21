import { turso, setCors } from "../../lib/turso.js";

function wibDate() {
  return new Date(Date.now() + 7 * 60 * 60 * 1000);
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  try {
    if (req.method === "GET") {
      const result = await turso.execute(
        "SELECT * FROM keluhan ORDER BY created_at DESC, id DESC"
      );
      return res.status(200).json(result.rows);
    }

    if (req.method !== "POST") {
      return res.status(405).json({ error: "Method not allowed" });
    }

    const b = req.body || {};
    if (!b.pelanggan || !b.pengaduan) {
      return res.status(400).json({
        error: "Field 'pelanggan' dan 'pengaduan' wajib diisi",
      });
    }

    const now = wibDate();
    const yearShort = String(now.getUTCFullYear()).slice(-2);
    const prefix = `K-${yearShort}-`;
    const maxResult = await turso.execute({
      sql: `
        SELECT COALESCE(MAX(CAST(substr(nomor_keluhan, 6) AS INTEGER)), 0) AS max_num
        FROM keluhan
        WHERE nomor_keluhan LIKE ?
      `,
      args: [`${prefix}%`],
    });
    const nextNum = Number(maxResult.rows[0]?.max_num || 0) + 1;
    const nomorKeluhan = `${prefix}${String(nextNum).padStart(3, "0")}`;

    await turso.execute({
      sql: `
        INSERT INTO keluhan (
          nomor_keluhan, buku_tamu_id, tanggal_masuk, bagian, no_pelanggan,
          pelanggan, pengaduan, tingkat_risiko, root_cause, rekomendasi,
          deadline, respon_pelanggan, status, tanggal_selesai, sumber_data
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      args: [
        nomorKeluhan,
        b.bukuTamuId || null,
        b.tanggalMasuk || "",
        b.bagian || "",
        b.noPelanggan || "",
        b.pelanggan,
        b.pengaduan,
        b.tingkatRisiko || "",
        b.rootCause || "",
        b.rekomendasi || "",
        b.deadline || "",
        b.responPelanggan || "",
        b.status || "Ongoing",
        b.tanggalSelesai || null,
        b.sumberData || "",
      ],
    });

    return res.status(201).json({ success: true, noKeluhan: nomorKeluhan });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}
