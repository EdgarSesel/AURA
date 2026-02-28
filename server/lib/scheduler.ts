import cron from "node-cron";
import { db } from "../db.js";
import { callLLM } from "./llm-router.js";
import { sendPushNotification } from "./web-push.js";
import { discoverConnections } from "./smart-connections.js";
import { decryptPassword, fetchRecentEmails, processEmails } from "./email.js";
import { generateEmbedding, isEmbedderReady } from "../../embeddings.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

/** All users who have at least one active push subscription. */
function getUsersWithPush(): string[] {
  return (db.prepare("SELECT DISTINCT user_id FROM push_subscriptions").all() as any[]).map(r => r.user_id);
}

/** Insert an in-app notification (deduped by id). */
function insertNotif(userId: string, id: string, type: string, title: string, body: string, link?: string) {
  db.prepare(
    "INSERT OR IGNORE INTO notifications (id, user_id, type, title, body, link) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(id, userId, type, title, body, link ?? null);
}

// ── Task: morning briefing pre-generation (8:00 AM daily) ────────────────────

async function runMorningBriefing() {
  const users = getUsersWithPush();
  if (users.length === 0) return;

  const today = new Date().toISOString().slice(0, 10);
  console.log(`[Scheduler] Morning briefing for ${users.length} user(s)…`);

  for (const userId of users) {
    try {
      // Skip if already cached today
      const cached = db.prepare(
        "SELECT generated_at FROM briefing_cache WHERE user_id = ?"
      ).get(userId) as any;
      if (cached?.generated_at?.slice(0, 10) === today) {
        // Already fresh — just push-notify
        await sendPushNotification(userId, {
          title: "Good morning! Your briefing is ready",
          body: "Open AURA to see today's priorities and insights.",
          link: "/briefing",
        });
        continue;
      }

      // Generate briefing
      const tasks    = db.prepare("SELECT id, content FROM memory_nodes WHERE type = 'task'    AND user_id = ? LIMIT 5").all(userId) as any[];
      const projects = db.prepare("SELECT id, content FROM memory_nodes WHERE type = 'project' AND user_id = ? LIMIT 3").all(userId) as any[];

      const response = await callLLM({
        complexity: "high",
        messages: [
          { role: "system", content: "You are AURA. Respond only with a valid JSON object. No markdown, no code fences." },
          { role: "user",   content: `Generate a daily briefing JSON for:
TASKS: ${JSON.stringify(tasks)}
PROJECTS: ${JSON.stringify(projects)}
TODAY: ${new Date().toLocaleDateString()}

Return: {"date":"${new Date().toISOString()}","summary":"<2-3 sentences>","tasks":[{"id":"","title":"","priority":"high|medium|low","status":"pending"}],"insights":["","",""],"predictions":["",""]}` },
        ],
        maxTokens: 600,
      });

      const raw = response.choices[0]?.message?.content?.trim() ?? "";
      const cleaned = raw.replace(/^```(?:json)?\n?|\n?```$/gm, "").trim();
      const parsed = JSON.parse(cleaned);

      if (parsed?.summary) {
        db.prepare("INSERT OR REPLACE INTO briefing_cache (user_id, data, generated_at) VALUES (?, ?, ?)")
          .run(userId, JSON.stringify({ ...parsed, date: new Date().toISOString() }), new Date().toISOString());
      }

      await sendPushNotification(userId, {
        title: "Good morning! Your briefing is ready",
        body: parsed?.summary?.slice(0, 100) ?? "Open AURA to see today's priorities.",
        link: "/briefing",
      });

      insertNotif(userId, `briefing_${today}`, "briefing", "Morning briefing ready",
        "Your AI-generated daily briefing is ready.", "/briefing");

    } catch (err) {
      console.error(`[Scheduler] Briefing error for ${userId}:`, err);
    }
  }
}

// ── Task: stale task scan (9:00 AM daily) ─────────────────────────────────────

async function runStaleScan() {
  const users = getUsersWithPush();
  if (users.length === 0) return;

  const cutoff  = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
  const today   = new Date().toISOString().slice(0, 10);
  console.log(`[Scheduler] Stale scan for ${users.length} user(s)…`);

  for (const userId of users) {
    const stale = db.prepare(
      "SELECT id FROM memory_nodes WHERE user_id = ? AND type = 'task' AND created_at < ? LIMIT 3"
    ).all(userId, cutoff) as any[];

    for (const task of stale) {
      const notifId = `stale_${task.id}_${today}`;
      const body = `"${task.id}" hasn't been updated in 5+ days.`;
      insertNotif(userId, notifId, "reminder", "Stale task", body, "/memory");
      await sendPushNotification(userId, { title: "Stale task reminder", body, link: "/memory" });
    }
  }
}

// ── Task: weekly memory review (Sunday 10:00 AM) ──────────────────────────────

async function runWeeklyReview() {
  const users = getUsersWithPush();
  if (users.length === 0) return;

  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  console.log(`[Scheduler] Weekly review for ${users.length} user(s)…`);

  for (const userId of users) {
    try {
      const newNodes = db.prepare(
        "SELECT id, type, content FROM memory_nodes WHERE user_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 20"
      ).all(userId, weekAgo) as any[];

      if (newNodes.length === 0) continue;

      const response = await callLLM({
        complexity: "medium",
        messages: [{
          role: "user",
          content: `In 2 sentences, summarize what this person learned or worked on this week based on these new memory nodes:
${newNodes.map((n: any) => `- [${n.type}] ${n.id}: ${n.content}`).join("\n")}

Be specific. Start with "This week you..."`,
        }],
        maxTokens: 150,
      });

      const summary = response.choices[0]?.message?.content?.trim() ?? "You added new items to your knowledge graph this week.";
      const weekStr = new Date().toISOString().slice(0, 10);

      insertNotif(userId, `weekly_${weekStr}`, "weekly_review", "Weekly memory review", summary, "/memory");
      await sendPushNotification(userId, {
        title: "Your weekly AURA review",
        body: summary.slice(0, 120),
        link: "/memory",
      });

    } catch (err) {
      console.error(`[Scheduler] Weekly review error for ${userId}:`, err);
    }
  }
}

// ── Task: smart connection discovery (7:00 AM daily) ─────────────────────────

async function runSmartConnections() {
  const users = getUsersWithPush();
  console.log(`[Scheduler] Smart connections scan for ${users.length} user(s)…`);

  for (const userId of users) {
    try {
      const nodeCount = (db.prepare("SELECT COUNT(*) as c FROM node_embeddings WHERE user_id = ?").get(userId) as any).c;
      if (nodeCount < 5) continue;

      const found = discoverConnections(userId, 0.65, 10);
      if (found.length > 0) {
        const body = `AURA discovered ${found.length} potential connection${found.length > 1 ? 's' : ''} in your knowledge graph.`;
        insertNotif(userId, `connections_${new Date().toISOString().slice(0, 10)}`, "insight", "New connections found", body, "/graph");
        await sendPushNotification(userId, { title: "New connections found", body, link: "/graph" });
      }
    } catch (err) {
      console.error(`[Scheduler] Smart connections error for ${userId}:`, err);
    }
  }
}

// ── Task: hourly email sync ────────────────────────────────────────────────────

async function runEmailSync() {
  const configs = db.prepare("SELECT user_id, host, port, username, password_enc FROM email_config").all() as any[];
  if (configs.length === 0) return;

  console.log(`[Scheduler] Email sync for ${configs.length} user(s)…`);
  for (const cfg of configs) {
    try {
      const password = decryptPassword(cfg.password_enc);
      const emails   = await fetchRecentEmails(cfg.host, cfg.port, cfg.username, password, 20);
      const created  = await processEmails(cfg.user_id, emails);
      if (created > 0) {
        const body = `${created} new email${created !== 1 ? 's' : ''} imported into your memory graph.`;
        insertNotif(cfg.user_id, `email_sync_${Date.now()}`, "email", "New emails imported", body, "/email");
        await sendPushNotification(cfg.user_id, { title: "New emails imported", body, link: "/email" });
      }
    } catch (err) {
      console.error(`[Scheduler] Email sync error for ${cfg.user_id}:`, err);
    }
  }
}

// ── Task: habit reminders (every 15 minutes) ──────────────────────────────────

async function runHabitReminders() {
  const now    = new Date();
  const hh     = now.getHours().toString().padStart(2, "0");
  const mm     = now.getMinutes().toString().padStart(2, "0");
  const window = `${hh}:${mm}`;
  const today  = now.toISOString().slice(0, 10);

  // Find habits with reminder_time within the current 15-min window
  const habits = db.prepare(`
    SELECT h.id, h.user_id, h.name, h.icon
    FROM habits h
    WHERE h.reminder_time IS NOT NULL
      AND substr(h.reminder_time, 1, 5) >= ?
      AND substr(h.reminder_time, 1, 5) <  ?
  `).all(window, `${hh}:${(Math.floor(now.getMinutes() / 15) * 15 + 15).toString().padStart(2, "0")}`) as any[];

  for (const habit of habits) {
    // Skip if already completed today
    const done = db.prepare(
      "SELECT id FROM habit_completions WHERE habit_id = ? AND user_id = ? AND completed_date = ?"
    ).get(habit.id, habit.user_id, today);
    if (done) continue;

    const body = `${habit.icon} Don't forget: "${habit.name}" — mark it done!`;
    insertNotif(
      habit.user_id,
      `habit_reminder_${habit.id}_${today}_${window}`,
      "habit",
      "Habit reminder",
      body,
      "/habits"
    );
    await sendPushNotification(habit.user_id, { title: "Habit reminder", body, link: "/habits" });
  }
}

// ── Task: embedding retry (every 5 min) ───────────────────────────────────────

async function retryMissingEmbeddings() {
  if (!isEmbedderReady()) return;

  // Find up to 10 nodes that have no entry in node_embeddings
  const missing = db.prepare(`
    SELECT n.id, n.user_id, n.content
    FROM memory_nodes n
    LEFT JOIN node_embeddings e ON e.node_id = n.id AND e.user_id = n.user_id
    WHERE e.node_id IS NULL
    LIMIT 10
  `).all() as { id: string; user_id: string; content: string }[];

  if (missing.length === 0) return;

  console.log(`[Scheduler] Retrying embeddings for ${missing.length} node(s)…`);

  for (const node of missing) {
    try {
      const vec = await generateEmbedding(node.content);
      if (vec && vec.length > 0) {
        db.prepare(
          "INSERT OR REPLACE INTO node_embeddings (node_id, user_id, embedding) VALUES (?, ?, ?)"
        ).run(node.id, node.user_id, JSON.stringify(vec));
      }
    } catch (err) {
      console.error(`[Scheduler] Embedding retry failed for node ${node.id}:`, err);
    }
  }
}

// ── Automation execution engine ───────────────────────────────────────────────

import type { AutomationSpec } from "../routes/automations.js";

/** Execute the action part of an automation for a given user. */
export async function executeAutomationAction(userId: string, spec: AutomationSpec) {
  switch (spec.action.type) {
    case "notification": {
      const body = spec.action.message ?? spec.action.description;
      insertNotif(userId, `auto_${Date.now()}`, "automation", "Automation ran", body, "/");
      await sendPushNotification(userId, { title: "Automation ran", body, link: "/" });
      break;
    }
    case "briefing": {
      // Reuse morning briefing logic for this specific user
      const tasks    = db.prepare("SELECT id, content FROM memory_nodes WHERE type = 'task'    AND user_id = ? LIMIT 5").all(userId) as any[];
      const projects = db.prepare("SELECT id, content FROM memory_nodes WHERE type = 'project' AND user_id = ? LIMIT 3").all(userId) as any[];
      const resp = await callLLM({
        complexity: "high",
        messages: [
          { role: "system", content: "You are AURA. Respond only with a valid JSON object. No markdown." },
          { role: "user",   content: `Generate a daily briefing JSON.\nTASKS: ${JSON.stringify(tasks)}\nPROJECTS: ${JSON.stringify(projects)}\nTODAY: ${new Date().toLocaleDateString()}\nReturn: {"summary":"<2-3 sentences>","insights":["",""],"predictions":[""]}` },
        ],
        maxTokens: 400,
      });
      const raw     = resp.choices[0]?.message?.content?.trim() ?? "";
      const cleaned = raw.replace(/^```(?:json)?\n?|\n?```$/gm, "").trim();
      try {
        const parsed = JSON.parse(cleaned);
        if (parsed?.summary) {
          db.prepare("INSERT OR REPLACE INTO briefing_cache (user_id, data, generated_at) VALUES (?, ?, ?)")
            .run(userId, JSON.stringify({ ...parsed, date: new Date().toISOString() }), new Date().toISOString());
        }
      } catch { /* non-fatal */ }
      await sendPushNotification(userId, { title: "Briefing updated", body: "Your AURA briefing has been refreshed.", link: "/briefing" });
      insertNotif(userId, `auto_brief_${Date.now()}`, "automation", "Briefing refreshed", "Your daily briefing was regenerated by an automation.", "/briefing");
      break;
    }
    case "weekly_summary": {
      const weekAgo   = new Date(Date.now() - 7 * 86_400_000).toISOString();
      const newNodes  = db.prepare("SELECT id, type, content FROM memory_nodes WHERE user_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 20").all(userId, weekAgo) as any[];
      if (newNodes.length === 0) break;
      const resp = await callLLM({
        complexity: "medium",
        messages: [{ role: "user", content: `In 2 sentences, summarize what this person worked on this week:\n${newNodes.map((n: any) => `- [${n.type}] ${n.content}`).join("\n")}\n\nStart with "This week you..."` }],
        maxTokens: 150,
      });
      const summary = resp.choices[0]?.message?.content?.trim() ?? "You added new items this week.";
      insertNotif(userId, `auto_week_${Date.now()}`, "automation", "Weekly summary", summary, "/memory");
      await sendPushNotification(userId, { title: "Weekly summary", body: summary.slice(0, 120), link: "/memory" });
      break;
    }
    case "memory_scan": {
      const cutoff = new Date(Date.now() - 5 * 86_400_000).toISOString();
      const stale  = db.prepare("SELECT id FROM memory_nodes WHERE user_id = ? AND type = 'task' AND created_at < ? LIMIT 3").all(userId, cutoff) as any[];
      for (const t of stale) {
        const body = `Task "${t.id}" hasn't been updated in 5+ days.`;
        insertNotif(userId, `auto_stale_${t.id}_${Date.now()}`, "automation", "Stale task", body, "/memory");
        await sendPushNotification(userId, { title: "Stale task", body, link: "/memory" });
      }
      break;
    }
    case "create_note": {
      // Create a new note memory node with the automation's message as content
      const content = spec.action.message?.trim() || spec.action.description;
      if (content) {
        const nodeId = `auto_note_${Date.now()}`;
        db.prepare(
          "INSERT INTO memory_nodes (id, user_id, type, content, metadata) VALUES (?, ?, 'note', ?, '{}')"
        ).run(nodeId, userId, content);
        const body = `Note created: "${content.slice(0, 60)}…"`;
        insertNotif(userId, `auto_note_${Date.now()}`, "automation", "Note created", body, "/notes");
        await sendPushNotification(userId, { title: "Automation created a note", body, link: "/notes" });
        // Queue embedding in background
        generateEmbedding(content)
          .then(vec => {
            if (vec?.length) db.prepare("INSERT OR REPLACE INTO node_embeddings (node_id, user_id, embedding) VALUES (?, ?, ?)").run(nodeId, userId, JSON.stringify(vec));
          }).catch(() => {});
      }
      break;
    }
    case "web_summary": {
      // Summarise the user's recent web/URL memory nodes
      const urlNodes = db.prepare(
        "SELECT id, content FROM memory_nodes WHERE user_id = ? AND (type = 'file' OR content LIKE 'http%') ORDER BY created_at DESC LIMIT 10"
      ).all(userId) as any[];
      if (urlNodes.length === 0) break;
      const resp = await callLLM({
        complexity: "medium",
        messages: [{
          role: "user",
          content: `Summarise the key themes and takeaways from these recently ingested web/document sources in 3-4 bullet points:\n${urlNodes.map((n: any) => `- ${n.content.slice(0, 200)}`).join("\n")}\n\nBe concise and actionable.`,
        }],
        maxTokens: 300,
      });
      const summary = resp.choices[0]?.message?.content?.trim() ?? "No summary available.";
      insertNotif(userId, `auto_websum_${Date.now()}`, "automation", "Web content summary", summary, "/memory");
      await sendPushNotification(userId, { title: "Web summary ready", body: summary.slice(0, 120), link: "/memory" });
      break;
    }
  }
}

// ── Dynamic automation cron registry ─────────────────────────────────────────

// Map of automationId → ScheduledTask (so we can destroy and re-register)
const automationJobs = new Map<string, ReturnType<typeof cron.schedule>>();

/** (Re-)register all enabled automation crons for a user (or all users). */
export function registerAutomationCrons(forUserId?: string) {
  const rows = forUserId
    ? db.prepare("SELECT * FROM automations WHERE user_id = ? AND enabled = 1").all(forUserId) as any[]
    : db.prepare("SELECT * FROM automations WHERE enabled = 1").all() as any[];

  // Destroy old jobs that belong to affected user(s)
  for (const [id, job] of automationJobs.entries()) {
    const row = db.prepare("SELECT user_id FROM automations WHERE id = ?").get(id) as any;
    if (!row || !forUserId || row.user_id === forUserId) {
      job.stop();
      automationJobs.delete(id);
    }
  }

  for (const row of rows) {
    let spec: AutomationSpec;
    try { spec = JSON.parse(row.spec_json); } catch { continue; }
    if (!spec.trigger?.cron) continue;
    if (!cron.validate(spec.trigger.cron)) continue;

    const job = cron.schedule(spec.trigger.cron, async () => {
      try {
        await executeAutomationAction(row.user_id, spec);
        db.prepare("UPDATE automations SET last_run = ?, run_count = run_count + 1 WHERE id = ?")
          .run(new Date().toISOString(), row.id);
      } catch (err) {
        console.error(`[Automations] Error running "${row.name}":`, err);
      }
    });

    automationJobs.set(row.id, job);
  }

  if (rows.length > 0) {
    console.log(`[Automations] Registered ${rows.length} automation cron${rows.length !== 1 ? "s" : ""}${forUserId ? ` for ${forUserId}` : ""}.`);
  }
}

// ── Init ──────────────────────────────────────────────────────────────────────

export function initScheduler() {
  // 7:00 AM daily — smart connection discovery
  cron.schedule("0 7 * * *", () => { runSmartConnections().catch(console.error); });

  // 8:00 AM daily — morning briefing
  cron.schedule("0 8 * * *", () => { runMorningBriefing().catch(console.error); });

  // 9:00 AM daily — stale task scan
  cron.schedule("0 9 * * *", () => { runStaleScan().catch(console.error); });

  // Sunday 10:00 AM — weekly review
  cron.schedule("0 10 * * 0", () => { runWeeklyReview().catch(console.error); });

  // Every hour — email sync (only runs if users have email configured)
  cron.schedule("0 * * * *", () => { runEmailSync().catch(console.error); });

  // Every 15 minutes — habit reminders
  cron.schedule("*/15 * * * *", () => { runHabitReminders().catch(console.error); });

  // Every 5 minutes — retry missing embeddings
  cron.schedule("*/5 * * * *", () => { retryMissingEmbeddings().catch(console.error); });

  // Dynamic crons from user-created automations
  registerAutomationCrons();

  console.log("[AURA] Scheduler initialised (connections 7am, briefing 8am, stale scan 9am, weekly review Sun 10am, email sync hourly, habit reminders every 15min, embedding retry every 5min, automations dynamic).");
}
