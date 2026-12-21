import { createClient } from "@libsql/client";

const db = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

async function ensureTable() {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS keluhan (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      no_keluhan TEXT UNIQUE,
      tanggal_masuk TEXT,
      bagian TEXT,
      no_pelanggan TEXT,
      pengaduan TEXT,
      pelanggan TEXT,
      tingkat_risiko TEXT,
      root_cause TEXT,
      rekomendasi TEXT,
      deadline TEXT,
      respon_pelanggan TEXT,
      status TEXT,
      tanggal_selesai TEXT,
      sumber_data TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

export default async function handler(req, res) {
  await ensureTable();

  if (req.method === "GET") {
    try {
      const result = await db.execute("SELECT * FROM keluhan ORDER BY id DESC");
      return res.status(200).json(result.rows);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  if (req.method === "POST") {
    try {
      const b = req.body || {};
      const yearShort = String(new Date().getFullYear()).slice(-2);

      const countRes = await db.execute("SELECT COUNT(*) AS total FROM keluhan");
      const nextNum = Number(countRes.rows[0]?.total || 0) + 1;
      const noKeluhan = `K-${yearShort}-${String(nextNum).padStart(3, "0")}`;

      await db.execute({
        sql: `INSERT INTO keluhan (
          no_keluhan, tanggal_masuk, bagian, no_pelanggan, pengaduan,
          pelanggan, tingkat_risiko, root_cause, rekomendasi, deadline,
          respon_pelanggan, status, tanggal_selesai, sumber_data
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          noKeluhan,
          b.tanggalMasuk || "",
          b.bagian || "",
          b.noPelanggan || "",
          b.pengaduan || "",
          b.pelanggan || "",
          b.tingkatRisiko || "Rendah",
          b.rootCause || "",
          b.rekomendasi || "",
          b.deadline || "",
          b.responPelanggan || "",
          b.status || "Ongoing",
          b.tanggalSelesai || "",
          b.sumberData || ""
        ]
      });

      return res.status(201).json({ success: true, noKeluhan });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  return res.status(405).json({ error: "Method not allowed" });
}