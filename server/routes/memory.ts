import { Router } from "express";
import multer from "multer";
import { createRequire } from "module";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { db } from "../db.js";
import { authenticate } from "../middleware/auth.js";
import { crudLimiter, uploadLimiter } from "../middleware/rateLimit.js";
import { generateEmbedding, cosineSimilarity, isEmbedderReady } from "../../embeddings.js";
import { ingestUrl, deriveNodeId } from "../lib/ingest.js";
import { discoverConnections, getPendingSuggestions, acceptSuggestion, dismissSuggestion } from "../lib/smart-connections.js";
import { callVisionLLM } from "../lib/llm-router.js";

const IMG_DIR = path.join(process.cwd(), "data", "images");
fs.mkdirSync(IMG_DIR, { recursive: true });

const _require = createRequire(import.meta.url);
const pdfParse = _require("pdf-parse") as (buf: Buffer) => Promise<{ text: string }>;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

export const memoryRouter = Router();

const VALID_TYPES = ["person", "project", "idea", "task", "event", "file", "schedule", "note", "email"];

// ── Nodes ─────────────────────────────────────────────────────────────────────

memoryRouter.get("/nodes", authenticate, crudLimiter, (req: any, res) => {
  const page  = Math.max(1, Number(req.query.page)  || 1);
  const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 500));
  const offset = (page - 1) * limit;
  const total = (db.prepare("SELECT COUNT(*) as c FROM memory_nodes WHERE user_id = ?").get(req.user.id) as any).c;
  const nodes = db.prepare("SELECT * FROM memory_nodes WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?")
    .all(req.user.id, limit, offset);
  res.json({ nodes, total, page, limit, pages: Math.ceil(total / limit) });
});

memoryRouter.post("/nodes", authenticate, crudLimiter, (req: any, res) => {
  const { id, type, content, metadata } = req.body;
  if (!id?.trim() || !type?.trim() || !content?.trim()) {
    return res.status(400).json({ error: "id, type, and content are required" });
  }
  if (!VALID_TYPES.includes(type)) {
    return res.status(400).json({ error: `type must be one of: ${VALID_TYPES.join(", ")}` });
  }
  const nodeId = id.trim();
  const nodeContent = content.trim();
  db.prepare("INSERT OR REPLACE INTO memory_nodes (id, type, content, metadata, user_id) VALUES (?, ?, ?, ?, ?)")
    .run(nodeId, type, nodeContent, JSON.stringify(metadata ?? {}), req.user.id);
  res.json({ status: "ok", id: nodeId });

  const userId = req.user.id;
  generateEmbedding(`[${type}] ${nodeId}: ${nodeContent}`)
    .then(vec => db.prepare("INSERT OR REPLACE INTO node_embeddings (node_id, user_id, embedding) VALUES (?, ?, ?)").run(nodeId, userId, JSON.stringify(vec)))
    .catch(err => console.error(`[AURA] Embedding failed for "${nodeId}":`, err));
});

memoryRouter.delete("/nodes/:id", authenticate, crudLimiter, (req: any, res) => {
  const { id } = req.params;
  db.prepare("DELETE FROM memory_nodes  WHERE id = ? AND user_id = ?").run(id, req.user.id);
  db.prepare("DELETE FROM memory_edges  WHERE (source_id = ? OR target_id = ?) AND user_id = ?").run(id, id, req.user.id);
  db.prepare("DELETE FROM node_embeddings WHERE node_id = ? AND user_id = ?").run(id, req.user.id);
  res.json({ status: "ok" });
});

memoryRouter.post("/nodes/status", authenticate, crudLimiter, (req: any, res) => {
  const { id, status, priority } = req.body;
  const node = db.prepare("SELECT * FROM memory_nodes WHERE id = ? AND user_id = ?").get(id, req.user.id) as any;
  if (!node) return res.status(404).json({ error: "Node not found" });
  let meta: Record<string, any> = {};
  try { meta = JSON.parse(node.metadata || "{}"); } catch { /* use empty */ }
  meta.status = status;
  meta.priority = priority;
  db.prepare("UPDATE memory_nodes SET metadata = ? WHERE id = ? AND user_id = ?").run(JSON.stringify(meta), id, req.user.id);
  res.json({ status: "ok" });
});

// ── Edges ─────────────────────────────────────────────────────────────────────

memoryRouter.get("/edges", authenticate, crudLimiter, (req: any, res) => {
  const limit  = Math.min(2000, Math.max(1, Number(req.query.limit)  || 2000));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const total  = (db.prepare("SELECT COUNT(*) as c FROM memory_edges WHERE user_id = ?").get(req.user.id) as any).c;
  const edges  = db.prepare("SELECT * FROM memory_edges WHERE user_id = ? LIMIT ? OFFSET ?").all(req.user.id, limit, offset);
  res.json({ edges, total, limit, offset });
});

memoryRouter.post("/edges", authenticate, crudLimiter, (req: any, res) => {
  const { id, source_id, target_id, relation } = req.body;
  if (!source_id?.trim() || !target_id?.trim() || !relation?.trim()) {
    return res.status(400).json({ error: "source_id, target_id, and relation are required" });
  }
  const edgeId = id?.trim() || `e_${Date.now()}`;
  db.prepare("INSERT OR REPLACE INTO memory_edges (id, source_id, target_id, relation, user_id) VALUES (?, ?, ?, ?, ?)")
    .run(edgeId, source_id.trim(), target_id.trim(), relation.trim(), req.user.id);
  res.json({ id: edgeId, source_id: source_id.trim(), target_id: target_id.trim(), relation: relation.trim() });
});

memoryRouter.delete("/edges/:id", authenticate, crudLimiter, (req: any, res) => {
  db.prepare("DELETE FROM memory_edges WHERE id = ? AND user_id = ?").run(req.params.id, req.user.id);
  res.json({ status: "ok" });
});

// ── Semantic search ───────────────────────────────────────────────────────────

memoryRouter.post("/semantic-search", authenticate, crudLimiter, async (req: any, res) => {
  const { query, limit = 8 } = req.body;
  if (!query?.trim()) return res.status(400).json({ error: "query is required" });
  if (!isEmbedderReady()) return res.status(503).json({ error: "Embedding model is still loading" });

  const queryVector = await generateEmbedding(query.trim());
  const embRows = db.prepare("SELECT node_id, embedding FROM node_embeddings WHERE user_id = ?").all(req.user.id) as any[];
  if (embRows.length === 0) return res.json({ results: [] });

  const scored = embRows
    .map((row: any) => ({ nodeId: row.node_id, score: cosineSimilarity(queryVector, JSON.parse(row.embedding)) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  const nodes = scored
    .map(s => db.prepare("SELECT * FROM memory_nodes WHERE id = ? AND user_id = ?").get(s.nodeId, req.user.id))
    .filter(Boolean);

  res.json({ results: nodes, scores: scored.map(s => s.score) });
});

// ── File upload ───────────────────────────────────────────────────────────────

memoryRouter.post("/upload", authenticate, uploadLimiter, upload.single("file"), async (req: any, res) => {
  if (!req.file) return res.status(400).json({ error: "No file provided" });
  const { originalname, buffer } = req.file as Express.Multer.File;
  const ext = originalname.split(".").pop()?.toLowerCase() ?? "";
  const SUPPORTED = ["txt", "md", "csv", "json", "pdf"];
  if (!SUPPORTED.includes(ext)) {
    return res.status(400).json({ error: `Unsupported type. Supported: ${SUPPORTED.join(", ")}` });
  }
  try {
    const content = ext === "pdf"
      ? (await pdfParse(buffer)).text.slice(0, 12000)
      : buffer.toString("utf-8").slice(0, 12000);

    const nodeId = originalname.replace(/\.[^.]+$/, "").slice(0, 60).trim() || "Uploaded File";
    const now = new Date().toISOString();
    const meta = JSON.stringify({ filename: originalname, size: buffer.length, ext });

    const existing = db.prepare("SELECT id FROM memory_nodes WHERE id = ? AND user_id = ?").get(nodeId, req.user.id);
    if (existing) {
      db.prepare("UPDATE memory_nodes SET content = ?, metadata = ? WHERE id = ? AND user_id = ?").run(content, meta, nodeId, req.user.id);
    } else {
      db.prepare("INSERT INTO memory_nodes (id, type, content, metadata, created_at, user_id) VALUES (?, ?, ?, ?, ?, ?)").run(nodeId, "file", content, meta, now, req.user.id);
    }
    generateEmbedding(content).then(vec => {
      if (vec.length > 0) db.prepare("INSERT OR REPLACE INTO node_embeddings (node_id, user_id, embedding) VALUES (?, ?, ?)").run(nodeId, req.user.id, JSON.stringify(vec));
    }).catch(() => {});

    res.json({ success: true, nodeId, preview: content.slice(0, 200) });
  } catch (err: any) {
    console.error("Upload error:", err);
    res.status(500).json({ error: "Failed to process file" });
  }
});

// ── Export / Import ───────────────────────────────────────────────────────────

memoryRouter.get("/export", authenticate, (req: any, res) => {
  const uid = req.user.id;
  const data = {
    exported_at: new Date().toISOString(),
    nodes:         db.prepare("SELECT * FROM memory_nodes  WHERE user_id = ?").all(uid),
    edges:         db.prepare("SELECT * FROM memory_edges  WHERE user_id = ?").all(uid),
    profile:       db.prepare("SELECT * FROM user_profile  WHERE user_id = ?").all(uid),
    sessions:      db.prepare("SELECT * FROM sessions      WHERE user_id = ?").all(uid),
    conversations: db.prepare("SELECT * FROM conversations WHERE user_id = ?").all(uid),
  };
  res.setHeader("Content-Disposition", `attachment; filename="aura-export-${Date.now()}.json"`);
  res.json(data);
});

memoryRouter.post("/import", authenticate, crudLimiter, (req: any, res) => {
  const uid = req.user.id;
  const { nodes = [], edges = [], profile = [] } = req.body;
  const now = new Date().toISOString();

  const nodeStmt = db.prepare("INSERT OR REPLACE INTO memory_nodes (id, type, content, metadata, created_at, user_id) VALUES (?, ?, ?, ?, ?, ?)");
  for (const n of nodes as any[]) {
    if (!n.id || !n.content) continue;
    nodeStmt.run(n.id, n.type ?? "idea", n.content, n.metadata ?? "{}", n.created_at ?? now, uid);
  }

  const edgeStmt = db.prepare("INSERT OR REPLACE INTO memory_edges (id, source_id, target_id, relation, created_at, user_id) VALUES (?, ?, ?, ?, ?, ?)");
  for (const e of edges as any[]) {
    if (!e.source_id || !e.target_id) continue;
    edgeStmt.run(e.id ?? `e_${Date.now()}_${Math.random()}`, e.source_id, e.target_id, e.relation ?? "relates_to", e.created_at ?? now, uid);
  }

  const profStmt = db.prepare("INSERT OR REPLACE INTO user_profile (key, value, updated_at, user_id) VALUES (?, ?, ?, ?)");
  for (const p of profile as any[]) {
    if (!p.key) continue;
    profStmt.run(p.key, p.value ?? "", now, uid);
  }

  res.json({ success: true, imported: { nodes: nodes.length, edges: edges.length, profile: profile.length } });
});

// ── URL / YouTube ingestion ───────────────────────────────────────────────────

memoryRouter.post("/ingest-url", authenticate, uploadLimiter, async (req: any, res) => {
  const { url } = req.body;
  if (!url?.trim()) return res.status(400).json({ error: "url is required" });

  let parsedUrl: URL;
  try { parsedUrl = new URL(url.trim()); } catch {
    return res.status(400).json({ error: "Invalid URL" });
  }
  if (!["http:", "https:"].includes(parsedUrl.protocol)) {
    return res.status(400).json({ error: "Only http/https URLs are supported" });
  }

  try {
    const result = await ingestUrl(url.trim());
    const nodeId = deriveNodeId(url.trim(), result.title);
    const userId = req.user.id;
    const meta   = JSON.stringify({ url: url.trim(), source: result.source, title: result.title });

    const existing = db.prepare("SELECT id FROM memory_nodes WHERE id = ? AND user_id = ?").get(nodeId, userId);
    if (existing) {
      db.prepare("UPDATE memory_nodes SET content = ?, metadata = ? WHERE id = ? AND user_id = ?")
        .run(result.content, meta, nodeId, userId);
    } else {
      db.prepare("INSERT INTO memory_nodes (id, type, content, metadata, user_id) VALUES (?, 'file', ?, ?, ?)")
        .run(nodeId, result.content, meta, userId);
    }

    // Generate embedding in background
    generateEmbedding(result.content).then(vec => {
      if (vec.length > 0) {
        db.prepare("INSERT OR REPLACE INTO node_embeddings (node_id, user_id, embedding) VALUES (?, ?, ?)")
          .run(nodeId, userId, JSON.stringify(vec));
      }
    }).catch(() => {});

    res.json({ success: true, nodeId, title: result.title, source: result.source, preview: result.content.slice(0, 200) });
  } catch (err: any) {
    console.error("[AURA] ingest-url error:", err);
    res.status(500).json({ error: err?.message ?? "Failed to ingest URL" });
  }
});

// ── Smart Connection Suggestions ──────────────────────────────────────────────

memoryRouter.get("/suggestions", authenticate, crudLimiter, (req: any, res) => {
  const suggestions = getPendingSuggestions(req.user.id);
  res.json({ suggestions });
});

memoryRouter.post("/suggestions/discover", authenticate, crudLimiter, (req: any, res) => {
  const found = discoverConnections(req.user.id, 0.65, 10);
  res.json({ discovered: found.length, suggestions: found });
});

memoryRouter.post("/suggestions/accept", authenticate, crudLimiter, (req: any, res) => {
  const { source_id, target_id, relation } = req.body;
  if (!source_id || !target_id) return res.status(400).json({ error: "source_id and target_id required" });
  acceptSuggestion(req.user.id, source_id, target_id, relation ?? "related_to");
  res.json({ status: "ok" });
});

memoryRouter.post("/suggestions/dismiss", authenticate, crudLimiter, (req: any, res) => {
  const { source_id, target_id } = req.body;
  if (!source_id || !target_id) return res.status(400).json({ error: "source_id and target_id required" });
  dismissSuggestion(req.user.id, source_id, target_id);
  res.json({ status: "ok" });
});

// ── Image ingestion (E3 — Screenshot / Visual Memory) ────────────────────────

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 }, // 8MB
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith("image/")) cb(null, true);
    else cb(new Error("Only image files are accepted"));
  },
});

memoryRouter.post(
  "/ingest-image",
  authenticate,
  uploadLimiter,
  imageUpload.single("image"),
  async (req: any, res) => {
    if (!req.file) return res.status(400).json({ error: "No image file provided" });

    const { buffer, mimetype, originalname } = req.file as Express.Multer.File;
    const userId = req.user.id;
    const caption: string = (req.body?.caption ?? "").trim();

    // Stable node id based on content hash
    const hash   = crypto.createHash("md5").update(buffer).digest("hex").slice(0, 16);
    const nodeId = `img_${hash}`;

    // Skip if already processed
    const existing = db.prepare("SELECT id FROM memory_nodes WHERE id = ? AND user_id = ?").get(nodeId, userId);
    if (existing) {
      const node = db.prepare("SELECT content, metadata FROM memory_nodes WHERE id = ?").get(nodeId) as any;
      let meta: Record<string, any> = {};
      try { meta = JSON.parse(node.metadata || "{}"); } catch {}
      return res.json({ nodeId, preview: node.content.slice(0, 200), extracted: node.content, imageUrl: `/api/memory/image/${nodeId}`, alreadyExists: true });
    }

    // Save image to disk
    const ext     = (mimetype.split("/")[1] ?? "png").replace("jpeg", "jpg");
    const imgPath = path.join(IMG_DIR, `${nodeId}.${ext}`);
    fs.writeFileSync(imgPath, buffer);

    // Call vision LLM
    const base64 = buffer.toString("base64");
    const prompt = caption
      ? `${caption}\n\nAlso: Extract ALL visible text verbatim, describe what you see, and identify any action items or important information.`
      : "Extract ALL visible text verbatim from this image. Then describe what you see (UI, diagram, photo, etc.) and identify any action items, key names, numbers, or important information. Be thorough and specific.";

    let extracted = "";
    try {
      extracted = await callVisionLLM(base64, mimetype, prompt);
    } catch (err: any) {
      console.error("[Vision] LLM error:", err?.message ?? err);
      extracted = caption || `Image: ${originalname}`;
    }

    const content = [
      `# ${caption || originalname || "Image"}`,
      "",
      extracted,
    ].join("\n").trim();

    const metadata = JSON.stringify({
      imagePath: imgPath,
      imageUrl:  `/api/memory/image/${nodeId}`,
      mimeType:  mimetype,
      filename:  originalname,
      subtype:   "image",
      caption,
    });

    db.prepare(
      "INSERT OR IGNORE INTO memory_nodes (id, type, content, metadata, user_id) VALUES (?, 'file', ?, ?, ?)"
    ).run(nodeId, content, metadata, userId);

    // Queue embedding
    generateEmbedding(content)
      .then(vec => db.prepare("INSERT OR REPLACE INTO node_embeddings (node_id, user_id, embedding) VALUES (?, ?, ?)").run(nodeId, userId, JSON.stringify(vec)))
      .catch(() => {});

    res.json({
      nodeId,
      preview:    extracted.slice(0, 200),
      extracted,
      imageUrl:   `/api/memory/image/${nodeId}`,
    });
  }
);

/** Serve a stored image by node id (authenticated). */
memoryRouter.get("/image/:nodeId", authenticate, (req: any, res) => {
  const node = db
    .prepare("SELECT metadata FROM memory_nodes WHERE id = ? AND user_id = ?")
    .get(req.params.nodeId, req.user.id) as any;
  if (!node) return res.status(404).json({ error: "Not found" });

  let meta: Record<string, any> = {};
  try { meta = JSON.parse(node.metadata || "{}"); } catch {}

  const imgPath: string = meta.imagePath ?? "";
  if (!imgPath || !fs.existsSync(imgPath)) return res.status(404).json({ error: "Image file not found" });

  res.sendFile(path.resolve(imgPath));
});
