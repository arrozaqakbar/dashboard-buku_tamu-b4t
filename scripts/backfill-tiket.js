// scripts/backfill-tiket.js
// Membuat tiket_dashboard untuk entri buku_tamu lama yang belum punya tiket.
// Jalankan: node scripts/backfill-tiket.js  (butuh TURSO_DATABASE_URL & TURSO_AUTH_TOKEN)
import { turso } from "../lib/turso.js";
import { ensureSchema } from "../lib/schema.js";

await ensureSchema();

const missing = await turso.execute(`
  SELECT bt.id FROM buku_tamu bt
  LEFT JOIN tiket_dashboard td ON td.buku_tamu_id = bt.id
  WHERE td.id IS NULL
`);

let created = 0;
for (const row of missing.rows) {
  const exists = await turso.execute({
    sql: "SELECT 1 FROM tiket_dashboard WHERE nomor_tiket = ? LIMIT 1",
    args: [`BT-${row.id}`],
  });
  if (exists.rows.length > 0) continue;
  await turso.execute({
    sql: `INSERT INTO tiket_dashboard (buku_tamu_id, nomor_tiket, status)
          VALUES (?, ?, 'Menunggu')`,
    args: [row.id, `BT-${row.id}`],
  });
  created++;
}

console.log(`Backfill selesai. Tiket baru dibuat: ${created}`);
