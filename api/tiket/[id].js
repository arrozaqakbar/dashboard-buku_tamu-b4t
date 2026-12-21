import { turso, setCors } from "../../lib/turso.js";

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  const rawId = String(req.query.id || "");
  if (!rawId) {
    return res.status(400).json({ error: "ID tiket diperlukan" });
  }

  if (req.method !== "PATCH") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { status, petugas, catatan_internal } = req.body || {};
  const fields = [];
  const args = [];

  if (status !== undefined) {
    fields.push("status = ?");
    args.push(status);
    fields.push(
      status === "Selesai"
        ? "selesai_at = datetime('now', '+7 hours')"
        : "selesai_at = NULL"
    );
  }
  if (petugas !== undefined) {
    fields.push("petugas = ?");
    args.push(petugas || null);
  }
  if (catatan_internal !== undefined) {
    fields.push("catatan_internal = ?");
    args.push(catatan_internal);
  }

  if (fields.length === 0) {
    return res.status(400).json({ error: "Tidak ada field yang diperbarui" });
  }

  fields.push("updated_at = datetime('now', '+7 hours')");
  const lookupId = rawId.startsWith("BT-") ? rawId.slice(3) : rawId;

  try {
    const lookup = await turso.execute({
      sql: `
        SELECT id
        FROM tiket_dashboard
        WHERE nomor_tiket = ?
           OR CAST(id AS TEXT) = ?
           OR CAST(buku_tamu_id AS TEXT) = ?
        LIMIT 1
      `,
      args: [rawId, lookupId, lookupId],
    });

    if (lookup.rows.length === 0) {
      return res.status(404).json({ error: "Tiket tidak ditemukan" });
    }

    args.push(lookup.rows[0].id);
    await turso.execute({
      sql: `UPDATE tiket_dashboard SET ${fields.join(", ")} WHERE id = ?`,
      args,
    });

    return res.status(200).json({ success: true, id: lookup.rows[0].id });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}
