import { Router } from "express";
import { db } from "../db.js";
import { authenticate } from "../middleware/auth.js";
import { crudLimiter } from "../middleware/rateLimit.js";
import { getQuotaStatus } from "../lib/llm-router.js";
import { geocodeCity, getWeather } from "../lib/weather.js";

export const profileRouter = Router();

// ── User profile ──────────────────────────────────────────────────────────────

profileRouter.get("/profile", authenticate, (req: any, res) => {
  res.json(db.prepare("SELECT * FROM user_profile WHERE user_id = ?").all(req.user.id));
});

profileRouter.post("/profile", authenticate, crudLimiter, (req: any, res) => {
  const { key, value } = req.body;
  if (!key) return res.status(400).json({ error: "key is required" });
  db.prepare("INSERT OR REPLACE INTO user_profile (key, value, user_id) VALUES (?, ?, ?)").run(key, value, req.user.id);
  res.json({ status: "ok" });
});

// ── User settings ─────────────────────────────────────────────────────────────
// GET returns flat { key: value } object for Settings.tsx compatibility.
// POST accepts EITHER:
//   { key: string, value: string }   — single key-value (Onboarding, KnowledgeGraph)
//   { key1: val1, key2: val2, ... }  — batch (Settings.tsx save-all)

profileRouter.get("/settings", authenticate, (req: any, res) => {
  const rows = db.prepare("SELECT key, value FROM user_settings WHERE user_id = ?").all(req.user.id) as any[];
  const obj: Record<string, string> = {};
  for (const r of rows) obj[r.key] = r.value;
  res.json(obj);
});

profileRouter.post("/settings", authenticate, crudLimiter, (req: any, res) => {
  const stmt = db.prepare("INSERT OR REPLACE INTO user_settings (user_id, key, value) VALUES (?, ?, ?)");
  const body = req.body as Record<string, any>;
  // Single key-value pair: { key: "...", value: "..." }
  if (typeof body.key === "string" && "value" in body && Object.keys(body).length === 2) {
    stmt.run(req.user.id, body.key, String(body.value));
  } else {
    // Batch: { key1: val1, key2: val2, ... }
    for (const [k, v] of Object.entries(body)) {
      stmt.run(req.user.id, k, String(v));
    }
  }
  res.json({ status: "ok" });
});

// ── Quota status ──────────────────────────────────────────────────────────────

profileRouter.get("/quota", authenticate, (_req, res) => {
  res.json(getQuotaStatus());
});

// ── Location / Weather ────────────────────────────────────────────────────────

profileRouter.post("/location", authenticate, crudLimiter, async (req: any, res) => {
  const { city } = req.body;
  if (!city?.trim()) return res.status(400).json({ error: "city is required" });
  const geo = await geocodeCity(city.trim());
  if (!geo) return res.status(404).json({ error: "City not found" });

  const uid = req.user.id;
  const upsert = db.prepare("INSERT OR REPLACE INTO user_settings (user_id, key, value) VALUES (?, ?, ?)");
  upsert.run(uid, "location_lat", String(geo.lat));
  upsert.run(uid, "location_lon", String(geo.lon));
  upsert.run(uid, "location_name", geo.name);
  res.json({ status: "ok", ...geo });
});

profileRouter.get("/weather", authenticate, async (req: any, res) => {
  const weather = await getWeather(req.user.id);
  if (!weather) return res.json({ configured: false });
  res.json({ configured: true, ...weather });
});

// ── Mood ──────────────────────────────────────────────────────────────────────

profileRouter.post("/mood", authenticate, crudLimiter, (req: any, res) => {
  const { mood, energy, note } = req.body;
  if (!mood?.trim()) return res.status(400).json({ error: "mood is required" });
  const id = `mood_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  db.prepare("INSERT INTO mood_log (id, user_id, mood, energy, note) VALUES (?, ?, ?, ?, ?)")
    .run(id, req.user.id, mood.trim(), energy ?? null, note ?? null);
  res.json({ status: "ok", id });
});

profileRouter.get("/mood", authenticate, (req: any, res) => {
  const days = Math.min(90, Number(req.query.days) || 30);
  const moods = db.prepare(
    "SELECT * FROM mood_log WHERE user_id = ? AND created_at >= DATE('now', '-' || ? || ' days') ORDER BY created_at DESC"
  ).all(req.user.id, days);
  res.json(moods);
});

profileRouter.get("/mood/latest", authenticate, (req: any, res) => {
  const latest = db.prepare("SELECT * FROM mood_log WHERE user_id = ? ORDER BY created_at DESC LIMIT 1").get(req.user.id);
  res.json(latest ?? null);
});

// ── Reset ─────────────────────────────────────────────────────────────────────

profileRouter.delete("/reset", authenticate, (req: any, res) => {
  const uid = req.user.id;
  db.prepare("DELETE FROM memory_nodes  WHERE user_id = ?").run(uid);
  db.prepare("DELETE FROM memory_edges  WHERE user_id = ?").run(uid);
  db.prepare("DELETE FROM conversations WHERE user_id = ?").run(uid);
  db.prepare("DELETE FROM sessions      WHERE user_id = ?").run(uid);
  res.json({ status: "ok" });
});
