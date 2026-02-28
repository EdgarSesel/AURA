import { Router } from "express";
import { db } from "../db.js";
import { authenticate } from "../middleware/auth.js";
import { crudLimiter } from "../middleware/rateLimit.js";

export const conversationsRouter = Router();

/** Paginated conversation log (for AgentLogs page) */
conversationsRouter.get("/", authenticate, crudLimiter, (req: any, res) => {
  const page   = Math.max(1, Number(req.query.page) || 1);
  const limit  = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;
  const total  = (db.prepare("SELECT COUNT(*) as c FROM conversations WHERE user_id = ?").get(req.user.id) as any).c;
  const logs   = db.prepare("SELECT * FROM conversations WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?")
    .all(req.user.id, limit, offset);
  res.json({ logs, total, page, limit, pages: Math.ceil(total / limit) });
});

conversationsRouter.delete("/", authenticate, crudLimiter, (req: any, res) => {
  db.prepare("DELETE FROM conversations WHERE user_id = ?").run(req.user.id);
  res.json({ status: "ok" });
});

/** Full-text search across conversation content */
conversationsRouter.get("/search", authenticate, (req: any, res) => {
  const q = String(req.query.q ?? "").trim();
  if (q.length < 2) return res.json([]);

  const rows = db.prepare(`
    SELECT c.id, c.session_id, c.role, c.content, c.created_at, s.name AS session_name
    FROM conversations c
    LEFT JOIN sessions s ON s.id = c.session_id
    WHERE c.user_id = ?
      AND c.content LIKE ?
    ORDER BY c.created_at DESC
    LIMIT 20
  `).all(req.user.id, `%${q}%`) as any[];

  res.json(rows.map(r => ({
    id:           r.id,
    session_id:   r.session_id,
    session_name: r.session_name ?? "Chat",
    role:         r.role,
    snippet:      r.content.length > 100 ? r.content.slice(0, 100) + "…" : r.content,
    created_at:   r.created_at,
  })));
});

/** All messages for a specific session — no pagination needed (bounded by session) */
conversationsRouter.get("/:sessionId", authenticate, crudLimiter, (req: any, res) => {
  const history = db.prepare(
    "SELECT * FROM conversations WHERE session_id = ? AND user_id = ? ORDER BY created_at ASC"
  ).all(req.params.sessionId, req.user.id);
  res.json(history);
});

conversationsRouter.post("/", authenticate, crudLimiter, (req: any, res) => {
  const { id, session_id, role, content, thought_log } = req.body;
  db.prepare("INSERT INTO conversations (id, session_id, role, content, thought_log, user_id) VALUES (?, ?, ?, ?, ?, ?)")
    .run(id, session_id, role, content, JSON.stringify(thought_log ?? []), req.user.id);
  res.json({ status: "ok" });
});
