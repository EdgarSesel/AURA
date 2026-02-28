import { Router } from "express";
import { db } from "../db.js";
import { authenticate } from "../middleware/auth.js";
import { crudLimiter } from "../middleware/rateLimit.js";

export const sessionsRouter = Router();

sessionsRouter.get("/", authenticate, crudLimiter, (req: any, res) => {
  const page   = Math.max(1, Number(req.query.page) || 1);
  const limit  = Math.min(100, Math.max(1, Number(req.query.limit) || 100));
  const offset = (page - 1) * limit;
  const total  = (db.prepare("SELECT COUNT(*) as c FROM sessions WHERE user_id = ?").get(req.user.id) as any).c;
  const sessions = db.prepare("SELECT * FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?")
    .all(req.user.id, limit, offset);
  res.json({ sessions, total, page, limit });
});

sessionsRouter.post("/", authenticate, crudLimiter, (req: any, res) => {
  const { id, name, focus, system_instruction } = req.body;
  if (!id?.trim() || !name?.trim()) {
    return res.status(400).json({ error: "id and name are required" });
  }
  db.prepare("INSERT INTO sessions (id, name, focus, system_instruction, user_id) VALUES (?, ?, ?, ?, ?)")
    .run(id.trim(), name.trim(), focus ?? "", system_instruction ?? "", req.user.id);
  res.json({ status: "ok" });
});

sessionsRouter.patch("/:id", authenticate, crudLimiter, (req: any, res) => {
  const { name, focus } = req.body;
  if (name === undefined && focus === undefined) {
    return res.status(400).json({ error: "name or focus is required" });
  }
  if (name !== undefined) {
    if (!name?.trim()) return res.status(400).json({ error: "name cannot be empty" });
    db.prepare("UPDATE sessions SET name = ? WHERE id = ? AND user_id = ?").run(name.trim(), req.params.id, req.user.id);
  }
  if (focus !== undefined) {
    db.prepare("UPDATE sessions SET focus = ? WHERE id = ? AND user_id = ?").run(focus, req.params.id, req.user.id);
  }
  res.json({ status: "ok" });
});

sessionsRouter.delete("/:id", authenticate, crudLimiter, (req: any, res) => {
  const { id } = req.params;
  db.prepare("DELETE FROM conversations WHERE session_id = ? AND user_id = ?").run(id, req.user.id);
  db.prepare("DELETE FROM sessions WHERE id = ? AND user_id = ?").run(id, req.user.id);
  res.json({ status: "ok" });
});

/** POST /api/sessions/:id/branch?messageId=xxx — create a new session forked at a given message. */
sessionsRouter.post("/:id/branch", authenticate, crudLimiter, (req: any, res) => {
  const parentId  = req.params.id;
  const messageId = req.query.messageId as string | undefined;
  const userId    = req.user.id;

  const parent = db.prepare("SELECT * FROM sessions WHERE id = ? AND user_id = ?").get(parentId, userId) as any;
  if (!parent) return res.status(404).json({ error: "Session not found" });

  // Copy conversations up to (and including) the branch point message
  const convQuery = messageId
    ? "SELECT * FROM conversations WHERE session_id = ? AND user_id = ? AND id <= ? ORDER BY created_at ASC"
    : "SELECT * FROM conversations WHERE session_id = ? AND user_id = ? ORDER BY created_at ASC";
  const convArgs: any[] = messageId ? [parentId, userId, messageId] : [parentId, userId];
  const convsToCopy = db.prepare(convQuery).all(...convArgs) as any[];

  const newId   = `${parentId}_branch_${Date.now()}`;
  const newName = `${parent.name || "Chat"} (branch)`;

  db.prepare("INSERT INTO sessions (id, name, focus, system_instruction, user_id, parent_session_id, branch_point_msg_id) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(newId, newName, parent.focus ?? "", parent.system_instruction ?? "", userId, parentId, messageId ?? null);

  const insertConv = db.prepare(
    "INSERT INTO conversations (id, session_id, role, content, thought_log, user_id) VALUES (?, ?, ?, ?, ?, ?)"
  );
  for (const c of convsToCopy) {
    insertConv.run(`${newId}_${c.id}`, newId, c.role, c.content, c.thought_log ?? null, userId);
  }

  res.json({ sessionId: newId, name: newName, copiedMessages: convsToCopy.length });
});
