import { Router } from "express";
import crypto from "crypto";
import { db } from "../db.js";
import { authenticate } from "../middleware/auth.js";

export const habitsRouter = Router();
habitsRouter.use(authenticate);

// ── Streak calculation ────────────────────────────────────────────────────────

function calcStreak(habitId: string, userId: string): number {
  const rows = db.prepare(
    "SELECT completed_date FROM habit_completions WHERE habit_id = ? AND user_id = ? ORDER BY completed_date DESC"
  ).all(habitId, userId) as any[];

  if (rows.length === 0) return 0;

  const today     = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

  // Streak must include today or yesterday to still be "active"
  if (rows[0].completed_date !== today && rows[0].completed_date !== yesterday) return 0;

  let streak = 1;
  for (let i = 1; i < rows.length; i++) {
    const prev = new Date(rows[i - 1].completed_date).getTime();
    const curr = new Date(rows[i].completed_date).getTime();
    if (Math.round((prev - curr) / 86_400_000) === 1) {
      streak++;
    } else {
      break;
    }
  }
  return streak;
}

/** Returns completed_date strings for the last `days` days (most-recent first). */
function getCompletionDays(habitId: string, userId: string, days = 14): string[] {
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
  const rows = db.prepare(
    "SELECT completed_date FROM habit_completions WHERE habit_id = ? AND user_id = ? AND completed_date >= ? ORDER BY completed_date DESC"
  ).all(habitId, userId, cutoff) as any[];
  return rows.map((r: any) => r.completed_date);
}

// ── GET /api/habits ───────────────────────────────────────────────────────────

habitsRouter.get("/habits", (req: any, res) => {
  const userId = req.user.id;
  const today  = new Date().toISOString().slice(0, 10);

  const habits = db.prepare(
    "SELECT id, name, icon, frequency, reminder_time, created_at FROM habits WHERE user_id = ? ORDER BY created_at ASC"
  ).all(userId) as any[];

  const result = habits.map(h => {
    const streak        = calcStreak(h.id, userId);
    const completedDays = getCompletionDays(h.id, userId, 14);
    const completedToday = completedDays.includes(today);
    return { ...h, streak, completedToday, completedDays };
  });

  res.json(result);
});

// ── POST /api/habits ──────────────────────────────────────────────────────────

habitsRouter.post("/habits", (req: any, res) => {
  const userId = req.user.id;
  const { name, icon = "✅", frequency = "daily", reminder_time } = req.body;

  if (!name?.trim()) return res.status(400).json({ error: "name is required" });

  const id = crypto.randomUUID();
  db.prepare(
    "INSERT INTO habits (id, user_id, name, icon, frequency, reminder_time) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(id, userId, name.trim(), icon, frequency, reminder_time ?? null);

  res.json({
    id, name: name.trim(), icon, frequency,
    reminder_time: reminder_time ?? null,
    streak: 0, completedToday: false, completedDays: [],
  });
});

// ── PUT /api/habits/:id ───────────────────────────────────────────────────────

habitsRouter.put("/habits/:id", (req: any, res) => {
  const userId = req.user.id;
  const { name, icon, frequency, reminder_time } = req.body;

  const habit = db.prepare("SELECT id FROM habits WHERE id = ? AND user_id = ?").get(req.params.id, userId);
  if (!habit) return res.status(404).json({ error: "Not found" });

  db.prepare(`
    UPDATE habits
    SET name          = COALESCE(?, name),
        icon          = COALESCE(?, icon),
        frequency     = COALESCE(?, frequency),
        reminder_time = COALESCE(?, reminder_time)
    WHERE id = ? AND user_id = ?
  `).run(name ?? null, icon ?? null, frequency ?? null, reminder_time ?? null, req.params.id, userId);

  res.json({ ok: true });
});

// ── DELETE /api/habits/:id ────────────────────────────────────────────────────

habitsRouter.delete("/habits/:id", (req: any, res) => {
  const userId = req.user.id;
  db.prepare("DELETE FROM habit_completions WHERE habit_id = ? AND user_id = ?").run(req.params.id, userId);
  db.prepare("DELETE FROM habits WHERE id = ? AND user_id = ?").run(req.params.id, userId);
  res.json({ ok: true });
});

// ── POST /api/habits/:id/complete ─────────────────────────────────────────────

habitsRouter.post("/habits/:id/complete", (req: any, res) => {
  const userId = req.user.id;
  const today  = new Date().toISOString().slice(0, 10);

  const habit = db.prepare("SELECT id FROM habits WHERE id = ? AND user_id = ?").get(req.params.id, userId);
  if (!habit) return res.status(404).json({ error: "Not found" });

  // Toggle: if already completed today, un-complete it
  const existing = db.prepare(
    "SELECT id FROM habit_completions WHERE habit_id = ? AND user_id = ? AND completed_date = ?"
  ).get(req.params.id, userId, today);

  if (existing) {
    db.prepare(
      "DELETE FROM habit_completions WHERE habit_id = ? AND user_id = ? AND completed_date = ?"
    ).run(req.params.id, userId, today);
    return res.json({ completedToday: false, streak: calcStreak(req.params.id, userId) });
  }

  db.prepare(
    "INSERT OR IGNORE INTO habit_completions (id, habit_id, user_id, completed_date) VALUES (?, ?, ?, ?)"
  ).run(crypto.randomUUID(), req.params.id, userId, today);

  res.json({ completedToday: true, streak: calcStreak(req.params.id, userId) });
});

// ── GET /api/habits/streaks (for chat/briefing context) ───────────────────────

habitsRouter.get("/habits/streaks", (req: any, res) => {
  const userId = req.user.id;
  const habits = db.prepare(
    "SELECT id, name, icon FROM habits WHERE user_id = ? ORDER BY created_at ASC"
  ).all(userId) as any[];

  const result = habits.map(h => ({ ...h, streak: calcStreak(h.id, userId) }));
  res.json(result);
});
