/**
 * AURA — Demo Seed Script
 *
 * Populates the database with a coherent demo dataset: a startup founder
 * building an AI productivity tool, with memory nodes, connections, and profile.
 *
 * Usage:
 *   npx tsx scripts/seed-demo.ts [username]
 *
 * If username is omitted, defaults to "demo". Creates the user if they don't
 * exist (password: demo1234). Existing nodes/edges are overwritten.
 */
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";
import bcrypt from "bcryptjs";
import crypto from "crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, "..", "aura.db");

const db = new Database(DB_PATH);

// ── Resolve or create the target user ────────────────────────────────────────

const username = process.argv[2] ?? "demo";
let user = db.prepare("SELECT * FROM users WHERE username = ?").get(username) as any;

if (!user) {
  const id = `u_${Date.now()}`;
  const hash = bcrypt.hashSync("demo1234", 10);
  db.prepare(
    "INSERT INTO users (id, username, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)"
  ).run(id, username, `${username}@aura.demo`, hash, new Date().toISOString());
  user = db.prepare("SELECT * FROM users WHERE username = ?").get(username) as any;
  console.log(`✓ Created user: ${username} / demo1234`);
} else {
  console.log(`✓ Seeding into existing user: ${username}`);
}

const userId = user.id;
const now = new Date().toISOString();

// ── Memory nodes (startup founder story) ─────────────────────────────────────

const nodes = [
  {
    id: "NovaMind AI",
    type: "project",
    content:
      "My startup: an AI-powered personal productivity layer that helps knowledge workers connect ideas, automate routine tasks, and surface insights proactively. Currently in closed beta with 12 users. Core differentiator: local-first with graph-based memory — no data leaves the device unless the user opts in.",
  },
  {
    id: "Sarah Chen",
    type: "person",
    content:
      "Co-founder and CTO. Ex-Google Brain engineer, PhD in distributed systems. Owns the entire backend and AI pipeline. Met at a YC hackathon in 2023. Has strong opinions about architecture — always right, which is annoying. Equity: 35%.",
  },
  {
    id: "Marcus Williams",
    type: "person",
    content:
      "Lead investor, Horizon Ventures. Wrote the $300k pre-seed check. Former founder himself — sold his analytics SaaS to Salesforce in 2019. Very bullish on personal AI but skeptical about our go-to-market. Next check-in: Q2 demo day.",
  },
  {
    id: "Alex Torres",
    type: "person",
    content:
      "Potential design hire. Portfolio is exceptional — shipped the Figma AI onboarding and Linear's command palette. Currently freelancing. Negotiating: $120k salary + 0.8% equity, 4-year vest. Would be a step-change for product quality.",
  },
  {
    id: "Competitor Analysis",
    type: "idea",
    content:
      "Main competitors: (1) Notion AI — too generic, no graph, slow. (2) Mem.ai — closest in vision, but $15/mo and US-only sync. (3) Rewind AI — privacy concerns, macOS only. (4) Obsidian + AI plugins — powerful but requires technical setup. Our moat: seamless onboarding + proactive surfacing, not just retrieval.",
  },
  {
    id: "Product Hunt Launch",
    type: "task",
    content:
      "Target: top 3 on Product Hunt launch day. Needs: (1) landing page redesign, (2) 90-second demo video, (3) 50 hunter upvote commitments pre-launch, (4) maker comment strategy. Draft launch copy written. Sarah building the demo environment. Tentative date: first Tuesday of Q2.",
  },
  {
    id: "Beta Feedback Session — March",
    type: "event",
    content:
      "User research session with 8 closed beta users on March 20, 2026, 2pm PT via Zoom. Agenda: (1) biggest friction points, (2) feature card sort, (3) willingness-to-pay exercise. Key hypothesis to validate: users want proactive suggestions, not just search. Recording consent forms sent.",
  },
  {
    id: "Series A Prep",
    type: "task",
    content:
      "Target raise: $2.5M at $10M post-money. Timeline: start process in Q3 after hitting 100 paying users. Need: updated pitch deck with unit economics, 6-month growth chart, 3 reference customers willing to do investor calls. Marcus has offered warm intros to 4 Tier-1 funds.",
  },
  {
    id: "Mobile App Strategy",
    type: "idea",
    content:
      "Mobile companion is the biggest unlock for daily retention. Web-only limits us to power users. Plan: React Native app sharing ~60% of the codebase. MVP scope: capture (voice note → memory node), quick chat, notifications for proactive insights. Sarah estimates 6 weeks for MVP. Dependency: stable API contract first.",
  },
  {
    id: "Stripe Integration",
    type: "task",
    content:
      "Implement billing before Product Hunt launch. Plans: Free (50 nodes, 1 chat session/day), Pro $12/mo (unlimited, semantic search, mobile), Team $29/user/mo (shared workspace, admin). Use Stripe Billing + customer portal. Webhook handler needed for subscription lifecycle events.",
  },
];

// ── Edges (relationships) ─────────────────────────────────────────────────────

const edges = [
  { source_id: "Sarah Chen",      target_id: "NovaMind AI",             relation: "co-founder" },
  { source_id: "Marcus Williams", target_id: "NovaMind AI",             relation: "invested_in" },
  { source_id: "NovaMind AI",     target_id: "Competitor Analysis",     relation: "informed_by" },
  { source_id: "NovaMind AI",     target_id: "Product Hunt Launch",     relation: "requires" },
  { source_id: "Product Hunt Launch", target_id: "Beta Feedback Session — March", relation: "preceded_by" },
  { source_id: "Series A Prep",   target_id: "Marcus Williams",         relation: "targeting" },
  { source_id: "NovaMind AI",     target_id: "Mobile App Strategy",     relation: "roadmap_item" },
  { source_id: "NovaMind AI",     target_id: "Stripe Integration",      relation: "depends_on" },
  { source_id: "Alex Torres",     target_id: "NovaMind AI",             relation: "candidate_for" },
  { source_id: "Mobile App Strategy", target_id: "Series A Prep",      relation: "key_metric_for" },
];

// ── User profile ──────────────────────────────────────────────────────────────

const profile = [
  { key: "name",            value: "Jordan" },
  { key: "comm_style",      value: "concise" },
  { key: "decision_pattern",value: "data_driven" },
  { key: "risk_tolerance",  value: "high" },
  { key: "primary_goal",    value: "Launch NovaMind AI, reach 100 paying users, raise Series A" },
  { key: "bio",             value: "Startup founder building personal AI tools. Ex-enterprise SaaS PM. Love systems thinking, building leverage, and compounding small wins." },
];

// ── Write everything to DB ────────────────────────────────────────────────────

console.log("\nSeeding memory nodes…");
const nodeStmt = db.prepare(
  "INSERT OR REPLACE INTO memory_nodes (id, type, content, metadata, created_at, user_id) VALUES (?, ?, ?, ?, ?, ?)"
);
for (const n of nodes) {
  nodeStmt.run(n.id, n.type, n.content, "{}", now, userId);
  console.log(`  ✓ ${n.type.padEnd(8)} — ${n.id}`);
}

console.log("\nSeeding connections…");
const edgeStmt = db.prepare(
  "INSERT OR REPLACE INTO memory_edges (id, source_id, target_id, relation, created_at, user_id) VALUES (?, ?, ?, ?, ?, ?)"
);
for (const e of edges) {
  const id = `e_${crypto.randomUUID()}`;
  edgeStmt.run(id, e.source_id, e.target_id, e.relation, now, userId);
  console.log(`  ✓ ${e.source_id} —[${e.relation}]→ ${e.target_id}`);
}

console.log("\nSeeding profile…");
const profStmt = db.prepare(
  "INSERT OR REPLACE INTO user_profile (key, value, updated_at, user_id) VALUES (?, ?, ?, ?)"
);
for (const p of profile) {
  profStmt.run(p.key, p.value, now, userId);
}
console.log(`  ✓ ${profile.length} profile fields`);

// Mark onboarding complete so the overlay doesn't appear
db.prepare(
  "INSERT OR REPLACE INTO user_settings (user_id, key, value) VALUES (?, ?, ?)"
).run(userId, "onboarding_complete", "true");

console.log(`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Demo data seeded for: ${username}
  Memory nodes : ${nodes.length}
  Connections  : ${edges.length}
  Profile      : ${profile.length} fields
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Log in with: ${username} / demo1234
  (user created only if it didn't exist)
`);

db.close();
