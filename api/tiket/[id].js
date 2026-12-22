import { createClient } from "@libsql/client";

const db = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

export default async function handler(req, res) {
  const { id } = req.query;

  if (req.method === "PATCH" || req.method === "PUT") {
    try {
      const b = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
      const now = new Date();
      const pad = (n) => String(n).padStart(2, "0");
      const waktuRespon = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

      const existing = await db.execute({
        sql: "SELECT tx_number, assigned_to, status, catatan_cs FROM tiket_dashboard WHERE tx_number = ?",
        args: [id],
      });

      const curr = existing.rows[0] || {
        assigned_to: "Belum Di-assign",
        status: "Belum Di-assign",
        catatan_cs: "",
      };

      const assignedTo = b.assignedTo !== undefined ? b.assignedTo : curr.assigned_to;
      const status = b.status !== undefined ? b.status : curr.status;
      const catatanCS = b.catatanCS !== undefined ? b.catatanCS : curr.catatan_cs;

      await db.execute({
        sql: `INSERT INTO tiket_dashboard (tx_number, assigned_to, status, catatan_cs, waktu_respon)
              VALUES (?, ?, ?, ?, ?)
              ON CONFLICT(tx_number) DO UPDATE SET
                assigned_to = excluded.assigned_to,
                status = excluded.status,
                catatan_cs = excluded.catatan_cs,
                waktu_respon = excluded.waktu_respon`,
        args: [id, assignedTo, status, catatanCS, waktuRespon],
      });

      return res.status(200).json({ success: true, txNumber: id });
    } catch (err) {
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  return res.status(405).json({ error: "Method not allowed" });
}