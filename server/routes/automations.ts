/**
 * AURA Natural Language Automations — Phase E6
 *
 * Users describe what they want in plain English ("Every Monday at 9am,
 * generate my weekly briefing"). The LLM parses it into a structured spec
 * (cron expression + action type). The scheduler registers live cron jobs
 * from the DB on startup and on creation/update.
 */

import { Router } from "express";
import crypto from "crypto";
import cron from "node-cron";
import { db } from "../db.js";
import { authenticate } from "../middleware/auth.js";
import { callLLM } from "../lib/llm-router.js";
import { registerAutomationCrons } from "../lib/scheduler.js";

export const automationsRouter = Router();
automationsRouter.use(authenticate);

// ── Types ─────────────────────────────────────────────────────────────────────

export interface AutomationSpec {
  trigger: {
    type: "schedule";
    cron: string;         // 5-field node-cron expression
    description: string;
  };
  action: {
    type: "notification" | "briefing" | "weekly_summary" | "memory_scan" | "create_note" | "web_summary";
    message?: string;     // used by "notification" and "create_note" actions
    description: string;
  };
  plain_english: string;
}

// ── NL → spec via LLM ────────────────────────────────────────────────────────

export async function parseAutomationSpec(description: string): Promise<{ name: string; spec: AutomationSpec } | null> {
  const response = await callLLM({
    complexity: "medium",
    messages: [
      {
        role: "system",
        content: "You are an assistant that converts natural language automation descriptions into structured specs. Respond only with valid JSON.",
      },
      {
        role: "user",
        content: `Parse this automation into a structured spec:

"${description}"

Return JSON with this exact structure (no markdown, just JSON):
{
  "name": "short 3-5 word name",
  "spec": {
    "trigger": {
      "type": "schedule",
      "cron": "valid 5-field cron expression",
      "description": "human-readable trigger e.g. 'Every Monday at 9am'"
    },
    "action": {
      "type": "notification|briefing|weekly_summary|memory_scan|create_note|web_summary",
      "message": "(optional) custom message text if type=notification",
      "description": "what this action does"
    },
    "plain_english": "Full plain English summary of the automation"
  }
}

Action types:
- notification: send a push notification + in-app alert with a custom message
- briefing: regenerate and deliver the daily AI briefing
- weekly_summary: generate a summary of the week's memory activity
- memory_scan: scan for stale tasks and send reminders
- create_note: create a new note in memory with the message content
- web_summary: summarise recently ingested web/URL content and send as notification

Default to reasonable timings if not specified. Use valid 5-field cron syntax.
Examples: "0 8 * * *" = 8am daily, "0 9 * * 1" = 9am Monday, "0 20 * * *" = 8pm daily.`,
      },
    ],
    maxTokens: 400,
  });

  const raw     = response.choices[0]?.message?.content?.trim() ?? "";
  const cleaned = raw.replace(/^```(?:json)?\n?|\n?```$/gm, "").trim();
  try {
    const parsed = JSON.parse(cleaned);
    if (!parsed?.spec?.trigger?.cron || !parsed?.spec?.action?.type) return null;
    // Validate cron is a real 5-field expression node-cron can execute
    if (!cron.validate(parsed.spec.trigger.cron)) return null;
    return { name: parsed.name ?? "Automation", spec: parsed.spec };
  } catch {
    return null;
  }
}

// ── GET /api/automations ──────────────────────────────────────────────────────

automationsRouter.get("/automations", (req: any, res) => {
  const rows = db.prepare(
    "SELECT id, name, description, spec_json, enabled, last_run, run_count, created_at FROM automations WHERE user_id = ? ORDER BY created_at DESC"
  ).all(req.user.id) as any[];

  res.json(rows.map(r => ({ ...r, spec: JSON.parse(r.spec_json), enabled: r.enabled === 1 })));
});

// ── POST /api/automations — parse NL + create ─────────────────────────────────

automationsRouter.post("/automations", async (req: any, res) => {
  const { description } = req.body;
  if (!description?.trim()) return res.status(400).json({ error: "description is required" });

  const parsed = await parseAutomationSpec(description.trim());
  if (!parsed) return res.status(422).json({ error: "Could not parse automation — try being more specific." });

  const id = crypto.randomUUID();
  db.prepare(
    "INSERT INTO automations (id, user_id, name, description, spec_json) VALUES (?, ?, ?, ?, ?)"
  ).run(id, req.user.id, parsed.name, description.trim(), JSON.stringify(parsed.spec));

  // Register cron for this user
  registerAutomationCrons(req.user.id);

  res.json({
    id,
    name:       parsed.name,
    description: description.trim(),
    spec:       parsed.spec,
    enabled:    true,
    last_run:   null,
    run_count:  0,
    created_at: new Date().toISOString(),
  });
});

// ── PUT /api/automations/:id — update / toggle ────────────────────────────────

automationsRouter.put("/automations/:id", (req: any, res) => {
  const userId = req.user.id;
  const row = db.prepare("SELECT id FROM automations WHERE id = ? AND user_id = ?").get(req.params.id, userId);
  if (!row) return res.status(404).json({ error: "Not found" });

  const { enabled, name, description } = req.body;
  db.prepare(`
    UPDATE automations
    SET enabled     = COALESCE(?, enabled),
        name        = COALESCE(?, name),
        description = COALESCE(?, description)
    WHERE id = ? AND user_id = ?
  `).run(
    enabled !== undefined ? (enabled ? 1 : 0) : null,
    name ?? null,
    description ?? null,
    req.params.id,
    userId,
  );

  registerAutomationCrons(userId);
  res.json({ ok: true });
});

// ── DELETE /api/automations/:id ───────────────────────────────────────────────

automationsRouter.delete("/automations/:id", (req: any, res) => {
  const userId = req.user.id;
  db.prepare("DELETE FROM automations WHERE id = ? AND user_id = ?").run(req.params.id, userId);
  registerAutomationCrons(userId);
  res.json({ ok: true });
});

// ── POST /api/automations/:id/run — manual trigger ───────────────────────────

automationsRouter.post("/automations/:id/run", async (req: any, res) => {
  const userId = req.user.id;
  const row = db.prepare("SELECT * FROM automations WHERE id = ? AND user_id = ?").get(req.params.id, userId) as any;
  if (!row) return res.status(404).json({ error: "Not found" });

  const { executeAutomationAction } = await import("../lib/scheduler.js");
  await executeAutomationAction(userId, JSON.parse(row.spec_json));

  db.prepare("UPDATE automations SET last_run = ?, run_count = run_count + 1 WHERE id = ?")
    .run(new Date().toISOString(), req.params.id);

  res.json({ ok: true, ranAt: new Date().toISOString() });
});

// ── POST /api/automations/parse-preview — preview without saving ──────────────

automationsRouter.post("/automations/parse-preview", async (req: any, res) => {
  const { description } = req.body;
  if (!description?.trim()) return res.status(400).json({ error: "description is required" });

  const parsed = await parseAutomationSpec(description.trim());
  if (!parsed) return res.status(422).json({ error: "Could not parse — try being more specific." });

  res.json(parsed);
});
