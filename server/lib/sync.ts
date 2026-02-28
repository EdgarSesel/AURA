/**
 * AURA Sync & Backup — Phase E5
 *
 * Serialises all per-user tables into a single JSON object.
 * Optionally AES-256-GCM encrypts the payload with a user-supplied passphrase.
 * Import uses INSERT OR IGNORE (local wins on conflict) so merges are safe.
 */

import crypto from "crypto";
import { db } from "../db.js";

// ── Tables included in a full backup ─────────────────────────────────────────

const SYNC_TABLES: Array<{ table: string; userCol: string }> = [
  { table: "sessions",          userCol: "user_id" },
  { table: "conversations",     userCol: "user_id" },
  { table: "memory_nodes",      userCol: "user_id" },
  { table: "memory_edges",      userCol: "user_id" },
  { table: "user_profile",      userCol: "user_id" },
  { table: "user_settings",     userCol: "user_id" },
  { table: "habits",            userCol: "user_id" },
  { table: "habit_completions", userCol: "user_id" },
  { table: "mood_log",          userCol: "user_id" },
];

// ── Export ────────────────────────────────────────────────────────────────────

export function exportUserData(userId: string): Record<string, any[]> {
  const data: Record<string, any[]> = {};
  for (const { table, userCol } of SYNC_TABLES) {
    try {
      data[table] = db.prepare(`SELECT * FROM ${table} WHERE ${userCol} = ?`).all(userId) as any[];
    } catch {
      data[table] = [];
    }
  }
  return data;
}

// ── Import (merge: INSERT OR IGNORE — local wins on conflict) ─────────────────

export function importUserData(
  userId: string,
  data: Record<string, any[]>
): { tables: number; rows: number } {
  let tables = 0;
  let rows   = 0;

  db.transaction(() => {
    for (const { table, userCol } of SYNC_TABLES) {
      const incoming = data[table];
      if (!Array.isArray(incoming) || incoming.length === 0) continue;

      const validRows = incoming.filter(r => r && typeof r === "object");
      if (validRows.length === 0) continue;

      const cols = Object.keys(validRows[0]);
      if (cols.length === 0) continue;

      const placeholders = cols.map(() => "?").join(", ");
      const stmt = db.prepare(
        `INSERT OR IGNORE INTO ${table} (${cols.join(", ")}) VALUES (${placeholders})`
      );

      tables++;
      for (const row of validRows) {
        // Always force the authenticated userId — prevents cross-user injection
        const values = cols.map(c => (c === userCol ? userId : row[c]));
        try {
          stmt.run(...values);
          rows++;
        } catch {
          // Skip rows with constraint violations
        }
      }
    }
  })();

  return { tables, rows };
}

// ── Encryption ────────────────────────────────────────────────────────────────

/** Encrypts a string with AES-256-GCM using a passphrase. Returns base64. */
export function encryptExport(plaintext: string, passphrase: string): string {
  const key = crypto.createHash("sha256").update(passphrase).digest();
  const iv  = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString("base64");
}

/** Decrypts base64 AES-256-GCM ciphertext produced by `encryptExport`. */
export function decryptImport(b64: string, passphrase: string): string {
  const buf  = Buffer.from(b64, "base64");
  const iv   = buf.subarray(0, 12);
  const tag  = buf.subarray(12, 28);
  const enc  = buf.subarray(28);
  const key  = crypto.createHash("sha256").update(passphrase).digest();
  const dec  = crypto.createDecipheriv("aes-256-gcm", key, iv);
  dec.setAuthTag(tag);
  return Buffer.concat([dec.update(enc), dec.final()]).toString("utf8");
}
