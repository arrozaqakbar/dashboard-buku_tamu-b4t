// lib/schema.js
// Helper skema + normalisasi kolom untuk tabel buku_tamu & tiket_dashboard (Turso/libSQL).
//
// Masalah yang ditangani:
// 1. POST /api/buku-tamu dulu hanya insert ke buku_tamu -> tidak muncul di dashboard
//    karena GET /api/tiket memakai INNER JOIN dengan tiket_dashboard.
// 2. Kolom yang dipakai tiap endpoint tidak konsisten (kontak vs wa, keperluan vs topik,
//    pesan, dll), sehingga data form "hilang" walau sudah ter-join.
// Solusi: pastikan struktur tabel, lalu selalu tulis ke kedua tabel secara bersamaan.

import { schemaState } from "./schema-cache.js";

const BOOKING_COLS = [
  "kontak",
  "wa",
  "topik",
  "detail_layanan",
  "kode_booking",
  "ambil_sampel",
  "pesan",
  "email",
  "sumber_info",
];

const TIKET_COLS = [
  "id",
  "buku_tamu_id",
  "nomor_tiket",
  "status",
  "petugas",
  "catatan_internal",
  "updated_at",
  "selesai_at",
];

async function listColumns(table) {
  const res = await tursoSafeExecute(`PRAGMA table_info(${table})`);
  return (res.rows || []).map((r) => String(r.name));
}

async function tursoSafeExecute(sqlOrOpts) {
  // Import lazily agar circular import tidak bermasalah.
  const { turso } = await import("./turso.js");
  return turso.execute(sqlOrOpts);
}

async function addMissingColumns(table, existingCols, wantedCols) {
  const existing = new Set(existingCols);
  for (const col of wantedCols) {
    if (!existing.has(col)) {
      await tursoSafeExecute(`ALTER TABLE ${table} ADD COLUMN ${col}`);
      existing.add(col);
    }
  }
  return existing;
}

/**
 * Memastikan tabel buku_tamu & tiket_dashboard ada beserta kolom-kolomnya.
 * Aman dipanggil berulang kali (hasilnya di-cache per instance serverless).
 * NOTE: schemaState.ready HANYA di-set true jika seluruh normalisasi kolom
 * berhasil. Jika sebagian gagal (mis. Turso menolak ALTER karena kolom sudah
 * ada dengan nama berbeda), kita tetap membaca daftar kolom aktual supaya
 * query berikutnya tidak mereferensikan kolom yang tidak ada.
 */
export async function ensureSchema() {
  if (schemaState.ready) return;

  await tursoSafeExecute(`
    CREATE TABLE IF NOT EXISTS buku_tamu (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nama TEXT NOT NULL,
      instansi TEXT DEFAULT '',
      keperluan TEXT DEFAULT '',
      kontak TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT (datetime('now', '+7 hours'))
    )
  `);

  await tursoSafeExecute(`
    CREATE TABLE IF NOT EXISTS tiket_dashboard (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      status TEXT DEFAULT 'Menunggu',
      created_at TIMESTAMP DEFAULT (datetime('now', '+7 hours'))
    )
  `);

  const btCols = await listColumns("buku_tamu");
  const tdCols = await listColumns("tiket_dashboard");

  try {
    await addMissingColumns("buku_tamu", btCols, BOOKING_COLS);
    await addMissingColumns("tiket_dashboard", tdCols, TIKET_COLS);
    schemaState.ready = true;
  } catch (err) {
    // Normalisasi kolom gagal sebagian -> jangan tandai ready, dan
    // simpan daftar kolom aktual supaya query memakai SQL fallback minimal.
    console.error("ensureSchema partial failure:", err.message);
    schemaState.btColumns = new Set(await listColumns("buku_tamu"));
    schemaState.tdColumns = new Set(await listColumns("tiket_dashboard"));
    throw err;
  }
}

/** Kolom buku_tamu yang benar-benar tersedia (setelah ensureSchema). */
export function hasBtColumn(col) {
  // Kolom inti selalu ada di semua versi skema -> aman direferensikan.
  if (["id", "nama", "instansi", "keperluan", "created_at"].includes(col)) return true;
  return schemaState.ready || !schemaState.btColumns || schemaState.btColumns.has(col);
}

/** Kolom tiket_dashboard yang benar-benar tersedia (setelah ensureSchema). */
export function hasTdColumn(col) {
  return schemaState.ready || !schemaState.tdColumns || schemaState.tdColumns.has(col);
}

/**
 * Bangun SELECT dashboard secara dinamis: kolom hasil normalisasi hanya
 * disertakan jika benar-benar ada di tabel, sehingga tidak pernah memicu
 * error "no such column" walau skema Turso belum/tidak bisa dinormalisasi.
 */
export function buildDashboardSelect() {
  const bt = (col) => (hasBtColumn(col) ? `bt.${col}` : "NULL");
  // Hanya boleh mereferensikan td.<col> jika LEFT JOIN benar-benar dipakai.
  const joinOk = hasTdColumn("buku_tamu_id");
  const td = (col) => (joinOk && hasTdColumn(col) ? `td.${col}` : "NULL");

  const nomorTiketExpr = joinOk && hasTdColumn("nomor_tiket")
    ? `COALESCE(td.nomor_tiket, 'BT-' || bt.id)`
    : `'BT-' || bt.id`;
  const statusExpr = joinOk && hasTdColumn("status")
    ? `COALESCE(td.status, 'Menunggu')`
    : `'Menunggu'`;

  return `
      SELECT
        ${joinOk ? "td.id" : "NULL"} AS ticket_id,
        bt.id AS buku_tamu_id,
        ${nomorTiketExpr} AS nomor_tiket,
        ${statusExpr} AS status,
        ${td("petugas")} AS petugas,
        ${td("catatan_internal")} AS catatan_internal,
        ${td("updated_at")} AS updated_at,
        ${td("selesai_at")} AS selesai_at,
        bt.created_at,
        bt.nama,
        ${hasBtColumn("wa") && hasBtColumn("kontak")
          ? "COALESCE(bt.wa, bt.kontak)"
          : hasBtColumn("wa")
          ? "bt.wa"
          : hasBtColumn("kontak")
          ? "bt.kontak"
          : "NULL"} AS wa,
        ${bt("instansi")} AS instansi,
        ${hasBtColumn("topik") && hasBtColumn("keperluan")
          ? "COALESCE(bt.topik, bt.keperluan)"
          : hasBtColumn("topik")
          ? "bt.topik"
          : "bt.keperluan"} AS topik,
        ${bt("detail_layanan")} AS detail_layanan,
        ${bt("kode_booking")} AS kode_booking,
        ${bt("ambil_sampel")} AS ambil_sampel,
        ${hasBtColumn("pesan") ? "COALESCE(bt.pesan, bt.keperluan)" : "bt.keperluan"} AS pesan,
        ${bt("email")} AS email,
        ${bt("sumber_info")} AS sumber_info
      FROM buku_tamu bt
      ${joinOk ? "LEFT JOIN tiket_dashboard td ON td.buku_tamu_id = bt.id" : ""}
      ORDER BY bt.created_at DESC, bt.id DESC
    `;
}

/**
 * Menulis satu entri form tamu ke buku_tamu DAN membuat tiket dashboard-nya
 * dalam satu operasi atomik (batch), sehingga data selalu muncul di keduanya.
 *
 * @returns {Promise<{bukuTamuId:number, nomorTiket:string}>}
 */
export async function createGuestEntryWithTicket(data) {
  await ensureSchema();

  const {
    nama,
    instansi = "",
    keperluan = "",
    kontak = "",
    wa = "",
    email = "",
    topik = "",
    detail_layanan = "",
    kode_booking = "",
    ambil_sampel = "",
    pesan = "",
    sumber_info = "",
  } = data || {};

  const statements = [];

  statements.push({
    sql: `INSERT INTO buku_tamu
            (nama, instansi, keperluan, kontak, wa, topik, detail_layanan,
             kode_booking, ambil_sampel, pesan, email, sumber_info)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      nama,
      instansi,
      keperluan,
      kontak,
      wa || kontak,
      topik || keperluan,
      detail_layanan,
      kode_booking,
      ambil_sampel,
      pesan || keperluan,
      email,
      sumber_info,
    ],
  });

  // Nomor tiket mengikuti pola BT-<id>, dihitung setelah insert buku_tamu
  // agar unik dan mudah dibaca petugas.
  statements.push({
    sql: `INSERT INTO tiket_dashboard (buku_tamu_id, nomor_tiket, status)
          SELECT id, 'BT-' || id, 'Menunggu'
          FROM buku_tamu
          ORDER BY id DESC LIMIT 1`,
    args: [],
  });

  const results = await (await import("./turso.js")).turso.batch(statements);

  const insertResult = results[0];
  const bukuTamuId = Number(insertResult.lastInsertRowid);
  return { bukuTamuId, nomorTiket: `BT-${bukuTamuId}` };
}
