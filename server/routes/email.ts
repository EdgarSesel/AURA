import { Router } from "express";
import { db } from "../db.js";
import { authenticate } from "../middleware/auth.js";
import { crudLimiter } from "../middleware/rateLimit.js";
import {
  encryptPassword,
  decryptPassword,
  fetchRecentEmails,
  processEmails,
  draftReply,
} from "../lib/email.js";

export const emailRouter = Router();

// ── Config ────────────────────────────────────────────────────────────────────

/** GET /api/email/config — return stored config (password omitted) */
emailRouter.get("/config", authenticate, (req: any, res) => {
  const cfg = db
    .prepare("SELECT host, port, username, last_sync FROM email_config WHERE user_id = ?")
    .get(req.user.id) as any;
  if (!cfg) return res.json(null);
  res.json(cfg);
});

/** POST /api/email/config — save IMAP credentials */
emailRouter.post("/config", authenticate, crudLimiter, async (req: any, res) => {
  const { host, port, username, password } = req.body;
  if (!host || !username || !password) {
    return res.status(400).json({ error: "host, username, and password are required" });
  }

  // Test the connection before saving
  try {
    await fetchRecentEmails(host, Number(port) || 993, username, password, 1);
  } catch (err: any) {
    return res.status(400).json({ error: `Connection failed: ${err.message ?? String(err)}` });
  }

  const encrypted = encryptPassword(password);
  db.prepare(
    "INSERT OR REPLACE INTO email_config (user_id, host, port, username, password_enc) VALUES (?, ?, ?, ?, ?)"
  ).run(req.user.id, host.trim(), Number(port) || 993, username.trim(), encrypted);

  res.json({ status: "ok" });
});

/** DELETE /api/email/config — remove IMAP credentials */
emailRouter.delete("/config", authenticate, crudLimiter, (req: any, res) => {
  db.prepare("DELETE FROM email_config WHERE user_id = ?").run(req.user.id);
  res.json({ status: "ok" });
});

// ── Sync ──────────────────────────────────────────────────────────────────────

/** POST /api/email/sync — fetch new emails and process them into memory nodes */
emailRouter.post("/sync", authenticate, crudLimiter, async (req: any, res) => {
  const cfg = db
    .prepare("SELECT host, port, username, password_enc FROM email_config WHERE user_id = ?")
    .get(req.user.id) as any;
  if (!cfg) return res.status(400).json({ error: "No email account configured" });

  try {
    const password = decryptPassword(cfg.password_enc);
    const emails   = await fetchRecentEmails(cfg.host, cfg.port, cfg.username, password, 20);
    const created  = await processEmails(req.user.id, emails);
    res.json({ fetched: emails.length, created });
  } catch (err: any) {
    console.error("[Email] Sync error:", err);
    res.status(500).json({ error: err.message ?? "Sync failed" });
  }
});

// ── Inbox ─────────────────────────────────────────────────────────────────────

/** GET /api/email/inbox — return email memory nodes ordered by date desc */
emailRouter.get("/inbox", authenticate, crudLimiter, (req: any, res) => {
  const limit = Math.min(100, Number(req.query.limit) || 50);
  const nodes = db
    .prepare(
      "SELECT id, content, metadata, created_at FROM memory_nodes WHERE user_id = ? AND type = 'email' ORDER BY created_at DESC LIMIT ?"
    )
    .all(req.user.id, limit) as any[];

  const emails = nodes.map(n => {
    let meta: Record<string, any> = {};
    try { meta = JSON.parse(n.metadata || "{}"); } catch { /* use empty */ }
    return {
      id:          n.id,
      content:     n.content,
      created_at:  n.created_at,
      from:        meta.from ?? "",
      subject:     meta.subject ?? "",
      date:        meta.date ?? n.created_at,
      priority:    meta.priority ?? "medium",
      action_items: meta.action_items ?? [],
      follow_ups:  meta.follow_ups ?? [],
    };
  });

  res.json(emails);
});

// ── Draft reply ───────────────────────────────────────────────────────────────

/** POST /api/email/draft-reply — LLM-drafts a reply for an email node */
emailRouter.post("/draft-reply", authenticate, crudLimiter, async (req: any, res) => {
  const { nodeId } = req.body;
  if (!nodeId) return res.status(400).json({ error: "nodeId is required" });

  try {
    const draft = await draftReply(req.user.id, nodeId);
    res.json({ draft });
  } catch (err: any) {
    res.status(500).json({ error: err.message ?? "Draft failed" });
  }
});
