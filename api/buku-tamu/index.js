import { turso, setCors } from "../../lib/turso.js";

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  try {
    if (req.method === "GET") {
      const result = await turso.execute("SELECT * FROM buku_tamu ORDER BY created_at DESC");
      return res.status(200).json(result.rows);
    }

    if (req.method === "POST") {
      const { nama, instansi, keperluan, kontak } = req.body || {};
      if (!nama || !keperluan) {
        return res.status(400).json({ error: "Field 'nama' dan 'keperluan' wajib diisi" });
      }

      await turso.execute({
        sql: `INSERT INTO buku_tamu (nama, instansi, keperluan, kontak)
              VALUES (?, ?, ?, ?)`,
        args: [nama, instansi || "", keperluan, kontak || ""],
      });

      return res.status(201).json({ success: true });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}