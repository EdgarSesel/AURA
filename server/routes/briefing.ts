import { Router } from "express";
import { db } from "../db.js";
import { authenticate } from "../middleware/auth.js";
import { aiLimiter } from "../middleware/rateLimit.js";
import { callLLM } from "../lib/llm-router.js";
import { isConnected, getEvents } from "../lib/google-calendar.js";
import { sendPushNotification } from "../lib/web-push.js";
import { getWeather } from "../lib/weather.js";

export const briefingRouter = Router();

// ── Proactive: notify user about tasks not touched in 5+ days ────────────────
function generateStalenessNotifications(userId: string) {
  const cutoff = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
  const staleTasks = db.prepare(
    "SELECT id FROM memory_nodes WHERE user_id = ? AND type = 'task' AND created_at < ? LIMIT 3"
  ).all(userId, cutoff) as any[];

  if (staleTasks.length === 0) return;

  // Only notify once per task per day to avoid spamming
  const todayStr = new Date().toISOString().slice(0, 10);
  const insertNote = db.prepare(
    "INSERT OR IGNORE INTO notifications (id, user_id, type, title, body, link) VALUES (?, ?, ?, ?, ?, ?)"
  );

  for (const task of staleTasks) {
    const notifId = `stale_${task.id}_${todayStr}`;
    const body = `"${task.id}" hasn't been updated in over 5 days. Consider reviewing it.`;
    const inserted = insertNote.run(notifId, userId, "reminder", "Stale task detected", body, "/memory");
    if (inserted.changes > 0) {
      sendPushNotification(userId, { title: "Stale task detected", body, link: "/memory" }).catch(() => {});
    }
  }
}

// ── Daily Briefing ─────────────────────────────────────────────────────────────
// Caches the generated briefing for the calendar day.
// Pass ?refresh=1 to force regeneration (used by the Refresh button in the UI).

briefingRouter.get("/briefing", authenticate, aiLimiter, async (req: any, res) => {
  const userId  = req.user.id;
  const forceRefresh = req.query.refresh === "1";
  const today   = new Date().toISOString().slice(0, 10); // "YYYY-MM-DD"

  // ── Serve cache if fresh (same calendar day) and not forced ──────────────────
  if (!forceRefresh) {
    const cached = db.prepare("SELECT data, generated_at FROM briefing_cache WHERE user_id = ?").get(userId) as any;
    if (cached && cached.generated_at?.slice(0, 10) === today) {
      return res.json(JSON.parse(cached.data));
    }
  }

  // ── Build context ─────────────────────────────────────────────────────────────
  const tasks    = db.prepare("SELECT * FROM memory_nodes WHERE type = 'task'    AND user_id = ? LIMIT 5").all(userId) as any[];
  const projects = db.prepare("SELECT * FROM memory_nodes WHERE type = 'project' AND user_id = ? LIMIT 3").all(userId) as any[];
  const files    = db.prepare("SELECT * FROM memory_nodes WHERE type IN ('file', 'schedule') AND user_id = ? LIMIT 3").all(userId) as any[];

  // Calendar events for the next 7 days (optional)
  let calendarEvents: { start: string; summary: string }[] = [];
  if (isConnected(userId)) {
    try { calendarEvents = (await getEvents(userId, 7)).map(e => ({ start: e.start, summary: e.summary })); }
    catch { /* non-critical */ }
  }

  const fallback = {
    date: new Date().toISOString(),
    summary: tasks.length > 0
      ? `You have ${tasks.length} active task${tasks.length !== 1 ? "s" : ""}. Focus on finishing ${projects[0]?.id || "your current work"}.`
      : "No urgent tasks found. A good day to explore new ideas or start a new project.",
    tasks: tasks.map((t: any) => ({ id: t.id, title: t.id, priority: "medium", status: "pending" })),
    insights: [
      `You have ${projects.length} active project${projects.length !== 1 ? "s" : ""} in your knowledge graph.`,
      "Your memory is growing — consider linking more ideas to your projects.",
      "AURA is ready to help you research any of your current tasks.",
    ],
    predictions: files.length > 0
      ? ["Based on your files, review upcoming deadlines this week.", "Consider scheduling a project sync soon."]
      : ["Upload a schedule or project file to enable predictive analysis.", "Add tasks to your memory to get workload predictions."],
  };

  // ── Generate via LLM ──────────────────────────────────────────────────────────
  let result = fallback;
  try {
    const calSection = calendarEvents.length > 0
      ? `CALENDAR (next 7 days): ${JSON.stringify(calendarEvents)}\n`
      : "";

    let weatherSection = "";
    try {
      const weather = await getWeather(userId);
      if (weather) weatherSection = `WEATHER: ${weather.temp}°C, ${weather.description} in ${weather.city}\n`;
    } catch { /* non-critical */ }

    const prompt = `Generate a daily briefing for a user with this knowledge graph data:
TASKS: ${JSON.stringify(tasks.map((t: any) => ({ id: t.id, content: t.content })))}
PROJECTS: ${JSON.stringify(projects.map((p: any) => ({ id: p.id, content: p.content })))}
FILES: ${JSON.stringify(files.map((f: any) => ({ id: f.id, content: f.content })))}
${calSection}${weatherSection}TODAY: ${new Date().toLocaleDateString()}

Return ONLY a valid JSON object with exactly this shape, no markdown:
{"date":"${new Date().toISOString()}","summary":"<2-3 sentences>","tasks":[{"id":"","title":"","priority":"high|medium|low","status":"pending"}],"insights":["","",""],"predictions":["",""]}`;

    const response = await callLLM({
      complexity: "high",
      messages: [
        { role: "system", content: "You are AURA. Respond only with a valid JSON object. No markdown, no code fences." },
        { role: "user",   content: prompt },
      ],
      maxTokens: 600,
    });

    const raw     = response.choices[0]?.message?.content?.trim() ?? "";
    const cleaned = raw.replace(/^```(?:json)?\n?|\n?```$/gm, "").trim();
    const parsed  = JSON.parse(cleaned);

    if (parsed.summary && Array.isArray(parsed.insights) && Array.isArray(parsed.tasks)) {
      result = { ...parsed, date: parsed.date || new Date().toISOString() };
    }
  } catch {
    // fallback stays
  }

  // ── Cache result ──────────────────────────────────────────────────────────────
  db.prepare("INSERT OR REPLACE INTO briefing_cache (user_id, data, generated_at) VALUES (?, ?, ?)")
    .run(userId, JSON.stringify(result), new Date().toISOString());

  // ── Proactive stale-task notifications (fire-and-forget) ─────────────────────
  generateStalenessNotifications(userId);

  res.json(result);
});

// ── Suggested prompts ─────────────────────────────────────────────────────────

const SUGGESTION_FALLBACK = [
  "What should I focus on today?",
  "Summarize what I've been working on",
  "What connections exist in my knowledge?",
];

briefingRouter.get("/suggestions", authenticate, aiLimiter, async (req: any, res) => {
  try {
    const nodes = db.prepare(
      "SELECT * FROM memory_nodes WHERE user_id = ? ORDER BY created_at DESC LIMIT 3"
    ).all(req.user.id) as any[];

    const nodeText = nodes.length > 0
      ? nodes.map(n => `- ${n.type}: ${n.content}`).join("\n")
      : "No memory items yet.";

    const response = await callLLM({
      complexity: "low",
      messages: [{
        role: "user",
        content: `Based on these recent memory items:\n${nodeText}\n\nSuggest 3 short, specific questions a user might want to ask their personal AI. Return a JSON array of 3 strings, nothing else.`,
      }],
      maxTokens: 150,
    });

    const text    = response.choices[0]?.message?.content?.trim() ?? "";
    const cleaned = text.replace(/^```json\n?|^```\n?|\n?```$/g, "").trim();
    const parsed  = JSON.parse(cleaned);

    if (Array.isArray(parsed) && parsed.length >= 3 && parsed.every(s => typeof s === "string")) {
      return res.json({ suggestions: parsed.slice(0, 3) });
    }
    res.json({ suggestions: SUGGESTION_FALLBACK });
  } catch {
    res.json({ suggestions: SUGGESTION_FALLBACK });
  }
});
