import { Router } from "express";
import { db } from "../db.js";
import { authenticate } from "../middleware/auth.js";
import {
  exportUserData,
  importUserData,
  encryptExport,
  decryptImport,
} from "../lib/sync.js";

export const syncRouter = Router();
syncRouter.use(authenticate);

// ── GET /api/sync/export — encrypted binary download ─────────────────────────

syncRouter.get("/sync/export", (req: any, res) => {
  const userId     = req.user.id;
  const passphrase = (req.query.passphrase as string) || userId;

  try {
    const data      = exportUserData(userId);
    const payload   = JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), data });
    const encrypted = encryptExport(payload, passphrase);
    const filename  = `aura-backup-${new Date().toISOString().slice(0, 10)}.enc`;

    // Record last export timestamp
    db.prepare(
      "INSERT OR REPLACE INTO user_settings (user_id, key, value) VALUES (?, 'last_export', ?)"
    ).run(userId, new Date().toISOString());

    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(Buffer.from(encrypted, "base64"));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/sync/import — decrypt + merge ───────────────────────────────────

syncRouter.post("/sync/import", (req: any, res) => {
  const userId     = req.user.id;
  const { encrypted, passphrase } = req.body;

  if (!encrypted) return res.status(400).json({ error: "encrypted is required" });

  try {
    const json   = decryptImport(encrypted, passphrase || userId);
    const parsed = JSON.parse(json);
    const result = importUserData(userId, parsed.data ?? parsed);
    res.json({ ok: true, ...result });
  } catch {
    res.status(400).json({ error: "Decryption failed — wrong passphrase or corrupted backup" });
  }
});

// ── GET /api/sync/stats — node counts ────────────────────────────────────────

syncRouter.get("/sync/stats", (req: any, res) => {
  const userId = req.user.id;

  const get = (sql: string) =>
    (db.prepare(sql).get(userId) as any)?.c ?? 0;

  const nodes         = get("SELECT COUNT(*) as c FROM memory_nodes WHERE user_id = ?");
  const conversations = get("SELECT COUNT(*) as c FROM conversations WHERE user_id = ?");
  const habits        = get("SELECT COUNT(*) as c FROM habits WHERE user_id = ?");

  const lastExport   = (db.prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'last_export'").get(userId) as any)?.value ?? null;
  const lastPush     = (db.prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'last_sync_push'").get(userId) as any)?.value ?? null;
  const lastPull     = (db.prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'last_sync_pull'").get(userId) as any)?.value ?? null;

  res.json({ nodes, conversations, habits, lastExport, lastPush, lastPull });
});

// ── POST /api/sync/supabase-config — save Supabase credentials ────────────────

syncRouter.post("/sync/supabase-config", (req: any, res) => {
  const userId = req.user.id;
  const { url, anon_key } = req.body;

  if (!url?.trim() || !anon_key?.trim()) {
    return res.status(400).json({ error: "url and anon_key are required" });
  }

  const upsert = db.prepare(
    "INSERT OR REPLACE INTO user_settings (user_id, key, value) VALUES (?, ?, ?)"
  );
  upsert.run(userId, "supabase_url",      url.trim());
  upsert.run(userId, "supabase_anon_key", anon_key.trim());

  res.json({ ok: true });
});

// ── GET /api/sync/supabase-config — check if configured ───────────────────────

syncRouter.get("/sync/supabase-config", (req: any, res) => {
  const userId = req.user.id;
  const url    = (db.prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'supabase_url'").get(userId) as any)?.value ?? null;
  res.json({ configured: !!url, url: url ?? null });
});

// ── POST /api/sync/push — push snapshot to Supabase ──────────────────────────

syncRouter.post("/sync/push", async (req: any, res) => {
  const userId = req.user.id;

  const supabaseUrl = (db.prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'supabase_url'").get(userId) as any)?.value;
  const supabaseKey = (db.prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'supabase_anon_key'").get(userId) as any)?.value;

  if (!supabaseUrl || !supabaseKey) {
    return res.status(400).json({ error: "Supabase not configured" });
  }

  try {
    const data    = exportUserData(userId);
    const payload = {
      user_id:     userId,
      backup_data: JSON.stringify(data),
      updated_at:  new Date().toISOString(),
    };

    const r = await fetch(`${supabaseUrl}/rest/v1/aura_backups`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey":        supabaseKey,
        "Authorization": `Bearer ${supabaseKey}`,
        "Prefer":        "resolution=merge-duplicates",
      },
      body: JSON.stringify(payload),
    });

    if (!r.ok) throw new Error(await r.text());

    const syncedAt = new Date().toISOString();
    db.prepare("INSERT OR REPLACE INTO user_settings (user_id, key, value) VALUES (?, 'last_sync_push', ?)").run(userId, syncedAt);

    res.json({ ok: true, syncedAt });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/sync/pull — pull snapshot from Supabase ────────────────────────

syncRouter.post("/sync/pull", async (req: any, res) => {
  const userId = req.user.id;

  const supabaseUrl = (db.prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'supabase_url'").get(userId) as any)?.value;
  const supabaseKey = (db.prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'supabase_anon_key'").get(userId) as any)?.value;

  if (!supabaseUrl || !supabaseKey) {
    return res.status(400).json({ error: "Supabase not configured" });
  }

  try {
    const r = await fetch(
      `${supabaseUrl}/rest/v1/aura_backups?user_id=eq.${encodeURIComponent(userId)}&select=backup_data,updated_at`,
      {
        headers: {
          "apikey":        supabaseKey,
          "Authorization": `Bearer ${supabaseKey}`,
        },
      }
    );

    if (!r.ok) throw new Error(await r.text());

    const rows = (await r.json()) as any[];
    if (!rows.length) return res.status(404).json({ error: "No remote backup found for this user" });

    const remoteData = JSON.parse(rows[0].backup_data);
    const result     = importUserData(userId, remoteData);

    const pulledAt = new Date().toISOString();
    db.prepare("INSERT OR REPLACE INTO user_settings (user_id, key, value) VALUES (?, 'last_sync_pull', ?)").run(userId, pulledAt);

    res.json({ ok: true, pulledAt: rows[0].updated_at, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});
