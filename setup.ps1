# setup.ps1 - Scaffold proyek dashboard-buku_tamu-b4t (Vercel + Turso)
$ErrorActionPreference = "Stop"
$utf8NoBom = [System.Text.UTF8Encoding]::new($false)

function Write-ProjectFile($RelativePath, $Content) {
    $fullPath = Join-Path $PWD $RelativePath
    $dir = Split-Path -Parent $fullPath
    if (-not (Test-Path -LiteralPath $dir)) {
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
    }
    [System.IO.File]::WriteAllText($fullPath, $Content, $utf8NoBom)
    Write-Host "Created: $RelativePath" -ForegroundColor Green
}

# 1. Buat struktur folder
New-Item -ItemType Directory -Force -Path "lib", "api\tiket", "api\buku-tamu" | Out-Null

# 2. package.json
Write-ProjectFile "package.json" @'
{
  "name": "dashboard-buku-tamu-b4t",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "dependencies": {
    "@libsql/client": "^0.14.0"
  }
}
'@

# 3. Install dependencies
Write-Host "Installing @libsql/client..." -ForegroundColor Cyan
npm install

# 4. .env.example & .gitignore
Write-ProjectFile ".gitignore" @'
node_modules
.env
.env.local
.vercel
'@

Write-ProjectFile ".env.example" @'
TURSO_DATABASE_URL=libsql://your-db-name.turso.io
TURSO_AUTH_TOKEN=your-turso-auth-token
'@

# 5. lib/turso.js
Write-ProjectFile "lib\turso.js" @'
import { createClient } from "@libsql/client";

export const turso = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

export function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}
'@

# 6. api/tiket/index.js (GET list & POST buat tiket otomatis TX-YY-MM-##)
Write-ProjectFile "api\tiket\index.js" @'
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
'@

# 7. api/tiket/[id].js (GET detail, PATCH status/update, DELETE)
Write-ProjectFile "api\tiket\[id].js" @'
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
'@

# 8. api/buku-tamu/index.js (GET list & POST tambah tamu)
Write-ProjectFile "api\buku-tamu\index.js" @'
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
'@

Write-Host "`nSelesai membuat lib/turso.js dan semua endpoint API Vercel!" -ForegroundColor Yellow