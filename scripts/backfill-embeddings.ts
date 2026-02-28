/**
 * AURA — Backfill Embeddings
 *
 * Generates embeddings for all memory nodes that don't have one yet.
 * Run once after upgrading to Phase 2, or after importing data.
 *
 * Usage:
 *   npx tsx scripts/backfill-embeddings.ts
 */
import Database from "better-sqlite3";
import { initEmbedder, generateEmbedding } from "../embeddings.js";

const db = new Database("aura.db");

async function main() {
  console.log("[backfill] Initializing embedding model...");
  await initEmbedder();
  console.log("[backfill] Model ready.");

  const nodes = db.prepare(
    `SELECT n.id, n.type, n.content, n.user_id
     FROM memory_nodes n
     LEFT JOIN node_embeddings e ON e.node_id = n.id AND e.user_id = n.user_id
     WHERE e.node_id IS NULL`
  ).all() as any[];

  if (nodes.length === 0) {
    console.log("[backfill] All nodes already have embeddings. Nothing to do.");
    return;
  }

  console.log(`[backfill] Embedding ${nodes.length} node(s)...`);

  const upsert = db.prepare(
    "INSERT OR REPLACE INTO node_embeddings (node_id, user_id, embedding) VALUES (?, ?, ?)"
  );

  let done = 0;
  for (const node of nodes) {
    try {
      const text = `[${node.type}] ${node.id}: ${node.content}`;
      const vector = await generateEmbedding(text);
      upsert.run(node.id, node.user_id, JSON.stringify(vector));
      done++;
      process.stdout.write(`\r[backfill] ${done}/${nodes.length} done`);
    } catch (err) {
      console.error(`\n[backfill] Failed for node "${node.id}":`, err);
    }
  }

  console.log(`\n[backfill] Complete. ${done}/${nodes.length} embeddings generated.`);
}

main().catch(err => {
  console.error("[backfill] Fatal error:", err);
  process.exit(1);
});
