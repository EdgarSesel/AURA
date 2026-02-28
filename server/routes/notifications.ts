import { Router } from "express";
import { db } from "../db.js";
import { authenticate } from "../middleware/auth.js";
import { crudLimiter } from "../middleware/rateLimit.js";
import { VAPID_PUBLIC_KEY } from "../lib/web-push.js";

export const notificationsRouter = Router();

/** List recent notifications for the user (unread first, then read, max 50). */
notificationsRouter.get("/", authenticate, crudLimiter, (req: any, res) => {
  const notifications = db.prepare(
    "SELECT * FROM notifications WHERE user_id = ? ORDER BY read ASC, created_at DESC LIMIT 50"
  ).all(req.user.id);
  res.json(notifications);
});

/** Count of unread notifications only. */
notificationsRouter.get("/unread-count", authenticate, crudLimiter, (req: any, res) => {
  const row = db.prepare("SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND read = 0").get(req.user.id) as any;
  res.json({ count: row.count });
});

/** Mark a single notification as read. */
notificationsRouter.patch("/:id/read", authenticate, crudLimiter, (req: any, res) => {
  db.prepare("UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?").run(req.params.id, req.user.id);
  res.json({ status: "ok" });
});

/** Mark all notifications as read. */
notificationsRouter.patch("/read-all", authenticate, crudLimiter, (req: any, res) => {
  db.prepare("UPDATE notifications SET read = 1 WHERE user_id = ?").run(req.user.id);
  res.json({ status: "ok" });
});

/** Delete all notifications for the user. */
notificationsRouter.delete("/", authenticate, crudLimiter, (req: any, res) => {
  db.prepare("DELETE FROM notifications WHERE user_id = ?").run(req.user.id);
  res.json({ status: "ok" });
});

// ── Web Push routes ───────────────────────────────────────────────────────────

/** Return the VAPID public key so the frontend can subscribe. */
notificationsRouter.get("/push-key", authenticate, crudLimiter, (_req, res) => {
  res.json({ publicKey: VAPID_PUBLIC_KEY });
});

/** Store a push subscription for the authenticated user. */
notificationsRouter.post("/push-subscribe", authenticate, crudLimiter, (req: any, res) => {
  const { endpoint, keys } = req.body;
  if (!endpoint || !keys?.p256dh || !keys?.auth) {
    return res.status(400).json({ error: "endpoint, keys.p256dh and keys.auth are required" });
  }
  db.prepare(`
    INSERT OR REPLACE INTO push_subscriptions (user_id, endpoint, keys_p256dh, keys_auth)
    VALUES (?, ?, ?, ?)
  `).run(req.user.id, endpoint, keys.p256dh, keys.auth);
  res.json({ status: "ok" });
});

/** Remove all push subscriptions for the authenticated user. */
notificationsRouter.delete("/push-unsubscribe", authenticate, crudLimiter, (req: any, res) => {
  db.prepare("DELETE FROM push_subscriptions WHERE user_id = ?").run(req.user.id);
  res.json({ status: "ok" });
});
