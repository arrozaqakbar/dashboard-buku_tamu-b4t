import { turso, setCors } from "../../lib/turso.js";
import { ensureSchema } from "../../lib/schema.js";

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
    await ensureSchema();

    // 1. Cari tiket existing via nomor_tiket / id / buku_tamu_id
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

    let ticketId;

    if (lookup.rows.length > 0) {
      ticketId = lookup.rows[0].id;
    } else {
      // 2. Fallback self-healing: entri lama hanya ada di buku_tamu (belum punya
      //    tiket dashboard). Cari dulu via nomor_tiket 'BT-<id>', kalau tetap tidak
      //    ada, buat tiketnya lebih dahulu, baru update.
      const bt = await turso.execute({
        sql: "SELECT id FROM buku_tamu WHERE CAST(id AS TEXT) = ? LIMIT 1",
        args: [lookupId],
      });
      if (bt.rows.length === 0) {
        return res.status(404).json({ error: "Tiket tidak ditemukan" });
      }
      const btId = bt.rows[0].id;

      const byNomor = await turso.execute({
        sql: "SELECT id FROM tiket_dashboard WHERE nomor_tiket = ? LIMIT 1",
        args: [`BT-${btId}`],
      });
      if (byNomor.rows.length > 0) {
        ticketId = byNomor.rows[0].id;
      } else {
        const created = await turso.execute({
          sql: `INSERT INTO tiket_dashboard (buku_tamu_id, nomor_tiket, status)
                VALUES (?, 'BT-' || ?, 'Menunggu')`,
          args: [btId, btId],
        });
        ticketId = Number(created.lastInsertRowid);
      }
    }

    args.push(ticketId);
    await turso.execute({
      sql: `UPDATE tiket_dashboard SET ${fields.join(", ")} WHERE id = ?`,
      args,
    });

    return res.status(200).json({ success: true, id: ticketId });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}
