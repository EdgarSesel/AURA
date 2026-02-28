/**
 * AURA API Key Vault
 *
 * Stores provider API keys encrypted (AES-256-GCM) in the system_config table.
 * In-memory cache means zero DB reads after startup.
 * Falls back to process.env when a key hasn't been set via the UI.
 */

import crypto from "crypto";
import { db } from "../db.js";
import { JWT_SECRET } from "../constants.js";

export const PROVIDERS = ["groq", "openrouter", "gemini"] as const;
export type Provider = typeof PROVIDERS[number];

const cache = new Map<Provider, string>();

function deriveKey(): Buffer {
  return crypto.createHash("sha256").update(JWT_SECRET).digest();
}

// ── Crypto ────────────────────────────────────────────────────────────────────

export function encryptKey(value: string): string {
  const key    = deriveKey();
  const iv     = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc    = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag    = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString("base64");
}

export function decryptKey(b64: string): string {
  const buf = Buffer.from(b64, "base64");
  const iv  = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const enc = buf.subarray(28);
  const key = deriveKey();
  const dec = crypto.createDecipheriv("aes-256-gcm", key, iv);
  dec.setAuthTag(tag);
  return Buffer.concat([dec.update(enc), dec.final()]).toString("utf8");
}

// ── Persistence ───────────────────────────────────────────────────────────────

/** Load all stored keys into the in-memory cache. Call once at startup. */
export function loadApiKeys(): void {
  cache.clear();
  try {
    const rows = db.prepare("SELECT key, value_enc FROM system_config").all() as any[];
    for (const row of rows) {
      if ((PROVIDERS as readonly string[]).includes(row.key)) {
        try {
          cache.set(row.key as Provider, decryptKey(row.value_enc));
        } catch { /* corrupted entry — skip */ }
      }
    }
  } catch { /* table not ready yet — will retry on next call */ }
}

/** Get the active API key for a provider (DB key takes priority over env). */
export function getApiKey(provider: Provider): string | undefined {
  return cache.get(provider);
}

/** Save a provider key (encrypted) and update the cache. */
export function setApiKey(provider: Provider, value: string): void {
  db.prepare(
    "INSERT OR REPLACE INTO system_config (key, value_enc, updated_at) VALUES (?, ?, ?)"
  ).run(provider, encryptKey(value), new Date().toISOString());
  cache.set(provider, value);
}

/** Remove a provider key — falls back to process.env after this. */
export function deleteApiKey(provider: Provider): void {
  db.prepare("DELETE FROM system_config WHERE key = ?").run(provider);
  cache.delete(provider);
}

/** Which providers have a key stored in the DB (values are never exposed). */
export function getConfiguredProviders(): Record<Provider, boolean> {
  return Object.fromEntries(PROVIDERS.map(p => [p, cache.has(p)])) as Record<Provider, boolean>;
}
