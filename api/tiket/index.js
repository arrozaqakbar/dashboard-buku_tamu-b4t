import { createClient } from "@libsql/client";

const db = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

async function ensureTables() {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS buku_tamu (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tx_number TEXT UNIQUE,
      timestamp TEXT,
      time_ms INTEGER,
      sapaan TEXT,
      nama TEXT,
      instansi TEXT,
      wa TEXT,
      wa_raw TEXT,
      email TEXT,
      layanan TEXT,
      pertanyaan TEXT
    )
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS tiket_dashboard (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tx_number TEXT UNIQUE,
      assigned_to TEXT DEFAULT 'Belum Di-assign',
      status TEXT DEFAULT 'Belum Di-assign',
      catatan_cs TEXT DEFAULT '',
      waktu_respon TEXT DEFAULT ''
    )
  `);
}

export default async function handler(req, res) {
  await ensureTables();

  if (req.method === "GET") {
    try {
      const r = await db.execute(`
        SELECT
          b.id AS rowNumber,
          b.tx_number AS txNumber,
          COALESCE(b.timestamp, '') AS timestamp,
          COALESCE(b.time_ms, 0) AS timeMs,
          COALESCE(b.sapaan, '') AS sapaan,
          COALESCE(b.nama, '') AS nama,
          COALESCE(b.instansi, '') AS instansi,
          COALESCE(b.wa, '') AS wa,
          COALESCE(b.wa_raw, '') AS waRaw,
          COALESCE(b.email, '') AS email,
          COALESCE(b.layanan, '') AS layanan,
          COALESCE(b.pertanyaan, '') AS pertanyaan,
          COALESCE(t.assigned_to, 'Belum Di-assign') AS assignedTo,
          COALESCE(t.status, 'Belum Di-assign') AS status,
          COALESCE(t.catatan_cs, '') AS catatanCS,
          COALESCE(t.waktu_respon, '') AS waktuRespon
        FROM buku_tamu b
        LEFT JOIN tiket_dashboard t ON b.tx_number = t.tx_number
        ORDER BY b.id DESC
      `);
      return res.status(200).json(r.rows);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  return res.status(405).json({ error: "Method not allowed" });
}