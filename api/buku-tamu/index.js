import { turso, setCors } from "../../lib/turso.js";
import { ensureSchema, createGuestEntryWithTicket } from "../../lib/schema.js";

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  try {
    if (req.method === "GET") {
      await ensureSchema();
      const result = await turso.execute(
        "SELECT * FROM buku_tamu ORDER BY created_at DESC, id DESC"
      );
      return res.status(200).json(result.rows);
    }

    if (req.method === "POST") {
      const b = req.body || {};
      const nama = b.nama;
      // 'keperluan' atau 'pesan'/'topik' boleh dipakai sebagai isi keperluan.
      const keperluan = b.keperluan || b.pesan || b.topik;
      if (!nama || !keperluan) {
        return res
          .status(400)
          .json({ error: "Field 'nama' dan 'keperluan' wajib diisi" });
      }

      // Tulis ke buku_tamu DAN tiket_dashboard sekaligus (atomik via batch),
      // supaya data form selalu muncul di tiket dashboard.
      const { bukuTamuId, nomorTiket } = await createGuestEntryWithTicket({
        ...b,
        nama,
        keperluan,
      });

      return res.status(201).json({
        success: true,
        id: bukuTamuId,
        bukuTamuId,
        nomorTiket,
      });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}
