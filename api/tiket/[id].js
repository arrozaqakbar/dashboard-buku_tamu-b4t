import { turso, setCors } from "../../lib/turso.js";

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  const { id } = req.query;
  if (!id) return res.status(400).json({ error: "ID tiket diperlukan" });

  try {
    if (req.method === "GET") {
      const result = await turso.execute({
        sql: "SELECT * FROM tiket_dashboard WHERE id = ?",
        args: [id],
      });
      if (result.rows.length === 0) {
        return res.status(404).json({ error: "Tiket tidak ditemukan" });
      }
      return res.status(200).json(result.rows[0]);
    }

    if (req.method === "PATCH") {
      const { status, topik, catatan } = req.body || {};
      const fields = [];
      const args = [];

      if (status !== undefined) {
        fields.push("status = ?");
        args.push(status);
      }
      if (topik !== undefined) {
        fields.push("topik = ?");
        args.push(topik);
      }
      if (catatan !== undefined) {
        fields.push("catatan = ?");
        args.push(catatan);
      }

      if (fields.length === 0) {
        return res.status(400).json({ error: "Tidak ada field yang diperbarui" });
      }

      args.push(id);
      await turso.execute({
        sql: `UPDATE tiket_dashboard SET ${fields.join(", ")} WHERE id = ?`,
        args,
      });

      return res.status(200).json({ id, updated: true });
    }

    if (req.method === "DELETE") {
      await turso.execute({
        sql: "DELETE FROM tiket_dashboard WHERE id = ?",
        args: [id],
      });
      return res.status(200).json({ id, deleted: true });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}