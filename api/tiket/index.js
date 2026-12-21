import { turso, setCors } from "../../lib/turso.js";

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  try {
    if (req.method === "GET") {
      const { status, topik } = req.query;
      let sql = "SELECT * FROM tiket_dashboard WHERE 1=1";
      const args = [];

      if (status) {
        sql += " AND status = ?";
        args.push(status);
      }
      if (topik) {
        sql += " AND topik = ?";
        args.push(topik);
      }
      sql += " ORDER BY created_at DESC";

      const result = await turso.execute({ sql, args });
      return res.status(200).json(result.rows);
    }

    if (req.method === "POST") {
      const { nama, instansi, topik, pesan, kontak } = req.body || {};
      if (!nama || !pesan) {
        return res.status(400).json({ error: "Field 'nama' dan 'pesan' wajib diisi" });
      }

      const now = new Date();
      const yy = String(now.getFullYear()).slice(-2);
      const mm = String(now.getMonth() + 1).padStart(2, "0");
      const prefix = `TX-${yy}-${mm}-`;

      const countRes = await turso.execute({
        sql: "SELECT COUNT(*) AS total FROM tiket_dashboard WHERE id LIKE ?",
        args: [`${prefix}%`],
      });
      const nextNum = String(Number(countRes.rows[0]?.total || 0) + 1).padStart(2, "0");
      const id = `${prefix}${nextNum}`;

      await turso.execute({
        sql: `INSERT INTO tiket_dashboard (id, nama, instansi, topik, pesan, kontak, status)
              VALUES (?, ?, ?, ?, ?, ?, 'Baru')`,
        args: [id, nama, instansi || "", topik || "Umum", pesan, kontak || ""],
      });

      return res.status(201).json({ id, status: "Baru" });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}