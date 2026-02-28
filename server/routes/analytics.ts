import { Router } from "express";
import { db } from "../db.js";
import { authenticate } from "../middleware/auth.js";
import { crudLimiter } from "../middleware/rateLimit.js";

export const analyticsRouter = Router();

analyticsRouter.get("/", authenticate, crudLimiter, (req: any, res) => {
  const uid = req.user.id;

  // Nodes created per day (last 30 days)
  const nodesByDate = db.prepare(`
    SELECT DATE(created_at) as date, COUNT(*) as count
    FROM memory_nodes WHERE user_id = ? AND created_at >= DATE('now', '-30 days')
    GROUP BY DATE(created_at) ORDER BY date
  `).all(uid);

  // Conversations per day (last 30 days)
  const conversationsByDate = db.prepare(`
    SELECT DATE(created_at) as date, COUNT(*) as count
    FROM conversations WHERE user_id = ? AND created_at >= DATE('now', '-30 days')
    GROUP BY DATE(created_at) ORDER BY date
  `).all(uid);

  // Activity heatmap — combined nodes + conversations per day (last 90 days)
  const heatmap = db.prepare(`
    SELECT date, SUM(count) as count FROM (
      SELECT DATE(created_at) as date, COUNT(*) as count
      FROM memory_nodes WHERE user_id = ? AND created_at >= DATE('now', '-90 days')
      GROUP BY DATE(created_at)
      UNION ALL
      SELECT DATE(created_at) as date, COUNT(*) as count
      FROM conversations WHERE user_id = ? AND created_at >= DATE('now', '-90 days')
      GROUP BY DATE(created_at)
    ) GROUP BY date ORDER BY date
  `).all(uid, uid);

  // Nodes by type
  const nodesByType = db.prepare(`
    SELECT type, COUNT(*) as count FROM memory_nodes WHERE user_id = ? GROUP BY type ORDER BY count DESC
  `).all(uid);

  // Top connected nodes (most edges)
  const topConnected = db.prepare(`
    SELECT node_id, COUNT(*) as connections FROM (
      SELECT source_id as node_id FROM memory_edges WHERE user_id = ?
      UNION ALL
      SELECT target_id as node_id FROM memory_edges WHERE user_id = ?
    ) GROUP BY node_id ORDER BY connections DESC LIMIT 10
  `).all(uid, uid) as any[];

  // Enrich with node data
  const topConnectedNodes = topConnected.map(tc => {
    const node = db.prepare("SELECT id, type, content FROM memory_nodes WHERE id = ? AND user_id = ?").get(tc.node_id, uid) as any;
    return node ? { ...node, connections: tc.connections } : null;
  }).filter(Boolean);

  // Chat stats
  const totalMessages = (db.prepare("SELECT COUNT(*) as c FROM conversations WHERE user_id = ?").get(uid) as any).c;
  const totalSessions = (db.prepare("SELECT COUNT(*) as c FROM sessions WHERE user_id = ?").get(uid) as any).c;
  const totalNodes = (db.prepare("SELECT COUNT(*) as c FROM memory_nodes WHERE user_id = ?").get(uid) as any).c;
  const totalEdges = (db.prepare("SELECT COUNT(*) as c FROM memory_edges WHERE user_id = ?").get(uid) as any).c;

  // Focus mode usage
  const focusUsage = db.prepare(`
    SELECT focus, COUNT(*) as count FROM sessions WHERE user_id = ? AND focus IS NOT NULL AND focus != '' GROUP BY focus ORDER BY count DESC
  `).all(uid);

  res.json({
    nodes_by_date: nodesByDate,
    conversations_by_date: conversationsByDate,
    heatmap,
    nodes_by_type: nodesByType,
    top_connected: topConnectedNodes,
    focus_usage: focusUsage,
    stats: { totalMessages, totalSessions, totalNodes, totalEdges },
  });
});
