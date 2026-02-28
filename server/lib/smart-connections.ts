import { db } from "../db.js";
import { cosineSimilarity } from "../../embeddings.js";

/**
 * Compare all node embedding pairs for a user and surface high-similarity
 * pairs that don't already have an explicit edge.
 */
export function discoverConnections(
  userId: string,
  threshold = 0.65,
  maxSuggestions = 10
): { source_id: string; target_id: string; score: number }[] {
  const embeddings = db
    .prepare("SELECT node_id, embedding FROM node_embeddings WHERE user_id = ?")
    .all(userId) as { node_id: string; embedding: string }[];

  if (embeddings.length < 2) return [];

  // Build set of existing edges (both directions)
  const edges = db
    .prepare("SELECT source_id, target_id FROM memory_edges WHERE user_id = ?")
    .all(userId) as { source_id: string; target_id: string }[];
  const edgeSet = new Set<string>();
  for (const e of edges) {
    edgeSet.add(`${e.source_id}::${e.target_id}`);
    edgeSet.add(`${e.target_id}::${e.source_id}`);
  }

  // Build set of already-dismissed suggestions
  const dismissed = db
    .prepare("SELECT source_id, target_id FROM connection_suggestions WHERE user_id = ? AND status = 'dismissed'")
    .all(userId) as { source_id: string; target_id: string }[];
  const dismissedSet = new Set<string>();
  for (const d of dismissed) {
    dismissedSet.add(`${d.source_id}::${d.target_id}`);
    dismissedSet.add(`${d.target_id}::${d.source_id}`);
  }

  // Pairwise similarity
  const parsed = embeddings.map(e => ({ id: e.node_id, vec: JSON.parse(e.embedding) as number[] }));
  const candidates: { source_id: string; target_id: string; score: number }[] = [];

  for (let i = 0; i < parsed.length; i++) {
    for (let j = i + 1; j < parsed.length; j++) {
      const a = parsed[i], b = parsed[j];
      const key = `${a.id}::${b.id}`;
      if (edgeSet.has(key) || dismissedSet.has(key)) continue;
      const score = cosineSimilarity(a.vec, b.vec);
      if (score >= threshold) {
        candidates.push({ source_id: a.id, target_id: b.id, score });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const top = candidates.slice(0, maxSuggestions);

  // Upsert into connection_suggestions
  const upsert = db.prepare(
    "INSERT OR REPLACE INTO connection_suggestions (user_id, source_id, target_id, score, status, created_at) VALUES (?, ?, ?, ?, 'pending', datetime('now'))"
  );
  for (const c of top) {
    upsert.run(userId, c.source_id, c.target_id, c.score);
  }

  return top;
}

/** Accept a suggestion — create an edge and mark suggestion as accepted. */
export function acceptSuggestion(
  userId: string,
  sourceId: string,
  targetId: string,
  relation: string = "related_to"
): void {
  const edgeId = `auto_${sourceId}_${targetId}`;
  db.prepare(
    "INSERT OR IGNORE INTO memory_edges (id, source_id, target_id, relation, user_id) VALUES (?, ?, ?, ?, ?)"
  ).run(edgeId, sourceId, targetId, relation, userId);

  db.prepare(
    "UPDATE connection_suggestions SET status = 'accepted' WHERE user_id = ? AND source_id = ? AND target_id = ?"
  ).run(userId, sourceId, targetId);
}

/** Dismiss a suggestion — mark it so it won't resurface. */
export function dismissSuggestion(
  userId: string,
  sourceId: string,
  targetId: string
): void {
  db.prepare(
    "UPDATE connection_suggestions SET status = 'dismissed' WHERE user_id = ? AND source_id = ? AND target_id = ?"
  ).run(userId, sourceId, targetId);
}

/** Get all pending suggestions for a user. */
export function getPendingSuggestions(userId: string) {
  return db
    .prepare(
      `SELECT cs.source_id, cs.target_id, cs.score,
              s.content AS source_content, s.type AS source_type,
              t.content AS target_content, t.type AS target_type
       FROM connection_suggestions cs
       JOIN memory_nodes s ON s.id = cs.source_id AND s.user_id = cs.user_id
       JOIN memory_nodes t ON t.id = cs.target_id AND t.user_id = cs.user_id
       WHERE cs.user_id = ? AND cs.status = 'pending'
       ORDER BY cs.score DESC
       LIMIT 20`
    )
    .all(userId);
}
