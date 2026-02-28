import Database from "better-sqlite3";
import { initEmbedder } from "../embeddings.js";

export const db = new Database("aura.db");

// ── Core schema ───────────────────────────────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    name TEXT,
    focus TEXT,
    system_instruction TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS memory_nodes (
    id TEXT PRIMARY KEY,
    type TEXT,
    content TEXT,
    metadata TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS memory_edges (
    id TEXT PRIMARY KEY,
    source_id TEXT,
    target_id TEXT,
    relation TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(source_id) REFERENCES memory_nodes(id),
    FOREIGN KEY(target_id) REFERENCES memory_nodes(id)
  );

  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    session_id TEXT,
    role TEXT,
    content TEXT,
    thought_log TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(session_id) REFERENCES sessions(id)
  );

  CREATE TABLE IF NOT EXISTS user_profile (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS user_settings (
    user_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT,
    PRIMARY KEY (user_id, key)
  );

  CREATE TABLE IF NOT EXISTS node_embeddings (
    node_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    embedding TEXT NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (node_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS api_quota (
    provider TEXT NOT NULL,
    date TEXT NOT NULL,
    tokens_used INTEGER DEFAULT 0,
    PRIMARY KEY (provider, date)
  );

  CREATE TABLE IF NOT EXISTS briefing_cache (
    user_id TEXT PRIMARY KEY,
    data    TEXT NOT NULL,
    generated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL,
    type       TEXT NOT NULL,
    title      TEXT NOT NULL,
    body       TEXT NOT NULL,
    read       INTEGER NOT NULL DEFAULT 0,
    link       TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// ── Safe migrations (add columns to existing tables) ─────────────────────────
const migrations = [
  "ALTER TABLE sessions      ADD COLUMN user_id TEXT DEFAULT 'default_user'",
  "ALTER TABLE memory_nodes  ADD COLUMN user_id TEXT DEFAULT 'default_user'",
  "ALTER TABLE memory_edges  ADD COLUMN user_id TEXT DEFAULT 'default_user'",
  "ALTER TABLE conversations ADD COLUMN user_id TEXT DEFAULT 'default_user'",
  "ALTER TABLE user_profile  ADD COLUMN user_id TEXT DEFAULT 'default_user'",
  // Phase A — Smart Actions
  "ALTER TABLE memory_nodes ADD COLUMN due_date TEXT",
  "ALTER TABLE memory_nodes ADD COLUMN reminder_at TEXT",
  // Phase A — Conversation branching (B3 prep)
  "ALTER TABLE sessions ADD COLUMN parent_session_id TEXT",
  "ALTER TABLE sessions ADD COLUMN branch_point_msg_id TEXT",
  // Phase A — OAuth tokens for Calendar
  `CREATE TABLE IF NOT EXISTS oauth_tokens (
    user_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    access_token TEXT NOT NULL,
    refresh_token TEXT,
    expires_at DATETIME,
    scope TEXT,
    PRIMARY KEY (user_id, provider)
  )`,
  `CREATE TABLE IF NOT EXISTS oauth_state (
    state TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`,
  // Phase B — Web Push
  `CREATE TABLE IF NOT EXISTS push_subscriptions (
    user_id  TEXT NOT NULL,
    endpoint TEXT NOT NULL,
    keys_p256dh TEXT NOT NULL,
    keys_auth   TEXT NOT NULL,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, endpoint)
  )`,
  // Phase B — Server config (VAPID keys, etc.)
  `CREATE TABLE IF NOT EXISTS server_config (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  // Phase D — Smart connections suggestions
  `CREATE TABLE IF NOT EXISTS connection_suggestions (
    user_id    TEXT NOT NULL,
    source_id  TEXT NOT NULL,
    target_id  TEXT NOT NULL,
    score      REAL NOT NULL,
    status     TEXT DEFAULT 'pending',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, source_id, target_id)
  )`,
  // Phase D — Mood tracking
  `CREATE TABLE IF NOT EXISTS mood_log (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL,
    mood       TEXT NOT NULL,
    energy     INTEGER,
    note       TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  // Phase E — Email integration
  `CREATE TABLE IF NOT EXISTS email_config (
    user_id      TEXT PRIMARY KEY,
    host         TEXT NOT NULL,
    port         INTEGER NOT NULL DEFAULT 993,
    username     TEXT NOT NULL,
    password_enc TEXT NOT NULL,
    last_sync    TEXT
  )`,
  // Phase E — Habits & Streaks
  `CREATE TABLE IF NOT EXISTS habits (
    id             TEXT PRIMARY KEY,
    user_id        TEXT NOT NULL,
    name           TEXT NOT NULL,
    icon           TEXT NOT NULL DEFAULT '✅',
    frequency      TEXT NOT NULL DEFAULT 'daily',
    reminder_time  TEXT,
    created_at     TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS habit_completions (
    id             TEXT PRIMARY KEY,
    habit_id       TEXT NOT NULL,
    user_id        TEXT NOT NULL,
    completed_date TEXT NOT NULL,
    created_at     TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(habit_id, completed_date)
  )`,
  // API key vault — stores provider keys encrypted (AES-256-GCM)
  `CREATE TABLE IF NOT EXISTS system_config (
    key        TEXT PRIMARY KEY,
    value_enc  TEXT NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  // Phase E — Natural Language Automations
  `CREATE TABLE IF NOT EXISTS automations (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL,
    name        TEXT NOT NULL,
    description TEXT NOT NULL,
    spec_json   TEXT NOT NULL,
    enabled     INTEGER NOT NULL DEFAULT 1,
    last_run    TEXT,
    run_count   INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
];
for (const m of migrations) {
  try { db.exec(m); } catch { /* column already exists — safe to ignore */ }
}

// ── Performance indexes (CREATE INDEX IF NOT EXISTS is idempotent) ────────────
const indexes = [
  "CREATE INDEX IF NOT EXISTS idx_memory_nodes_user_id     ON memory_nodes(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_memory_nodes_user_type   ON memory_nodes(user_id, type)",
  "CREATE INDEX IF NOT EXISTS idx_memory_nodes_created     ON memory_nodes(user_id, created_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_memory_edges_user_id     ON memory_edges(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_conversations_session    ON conversations(session_id, user_id)",
  "CREATE INDEX IF NOT EXISTS idx_node_embeddings_user     ON node_embeddings(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_sessions_user_id         ON sessions(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_habits_user_id           ON habits(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_habit_completions_habit  ON habit_completions(habit_id, user_id, completed_date)",
  "CREATE INDEX IF NOT EXISTS idx_automations_user_id      ON automations(user_id, enabled)",
  "CREATE INDEX IF NOT EXISTS idx_notifications_user_id    ON notifications(user_id, created_at DESC)",
];
for (const idx of indexes) {
  try { db.exec(idx); } catch { /* ignore */ }
}

// ── Warm up embedding model in background ────────────────────────────────────
initEmbedder().catch(() => { /* non-fatal — chat falls back to text search */ });
