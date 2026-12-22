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

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  await ensureTables();

  if (req.method === "GET") {
    try {
      const r = await db.execute("SELECT * FROM buku_tamu ORDER BY id DESC");
      return res.status(200).json(r.rows);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  if (req.method === "POST") {
    try {
      const b = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
      const now = new Date();
      const timeMs = Date.now();
      const pad = (n) => String(n).padStart(2, "0");
      const timestamp = b.timestamp || `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

      const countRes = await db.execute("SELECT COUNT(*) AS total FROM buku_tamu");
      const nextNum = Number(countRes.rows[0]?.total || 0) + 1;
      const txNumber = b.txNumber || b.tx_number || `TX-${String(nextNum).padStart(3, "0")}`;

      const waRaw = String(b.waRaw || b.wa || b.nomor_wa || b.no_wa || "").replace(/\D/g, "");
      const waFormatted = b.wa || b.nomor_wa || b.no_wa || waRaw;

      await db.execute({
        sql: `INSERT INTO buku_tamu (tx_number, timestamp, time_ms, sapaan, nama, instansi, wa, wa_raw, email, layanan, pertanyaan)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          txNumber,
          timestamp,
          timeMs,
          b.sapaan || "Bapak/Ibu",
          b.nama || b.name || "",
          b.instansi || b.perusahaan || "",
          waFormatted,
          waRaw,
          b.email || "",
          b.layanan || b.bidang || "Pengujian",
          b.pertanyaan || b.keterangan || b.pesan || ""
        ],
      });

      await db.execute({
        sql: `INSERT OR IGNORE INTO tiket_dashboard (tx_number, assigned_to, status, catatan_cs, waktu_respon)
              VALUES (?, 'Belum Di-assign', 'Belum Di-assign', '', '')`,
        args: [txNumber],
      });

      return res.status(201).json({ success: true, txNumber });
    } catch (err) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  return res.status(405).json({ error: "Method not allowed" });
}