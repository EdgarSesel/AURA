import { db } from "../db.js";
import { generateEmbedding, isEmbedderReady, cosineSimilarity } from "../../embeddings.js";
import { ingestUrl, deriveNodeId } from "./ingest.js";

export interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, { type: string; description: string; required?: boolean }>;
}

export const TOOL_REGISTRY: ToolDef[] = [
  {
    name: "create_memory",
    description: "Save a new entity to the knowledge graph (person, project, idea, event). Use when the user wants to remember or record something specific.",
    parameters: {
      id:      { type: "string", description: "Short unique identifier in snake_case, max 60 chars", required: true },
      type:    { type: "string", description: "One of: person, project, idea, event, file", required: true },
      content: { type: "string", description: "1-3 sentence description of the entity", required: true },
    },
  },
  {
    name: "create_task",
    description: "Create a task or to-do item in the knowledge graph. Use when the user says they need to do something or wants to track an action item.",
    parameters: {
      id:       { type: "string", description: "Short task identifier in snake_case", required: true },
      content:  { type: "string", description: "What needs to be done", required: true },
      due_date: { type: "string", description: "Due date in YYYY-MM-DD format", required: false },
    },
  },
  {
    name: "set_reminder",
    description: "Set a reminder at a specific date and time. Use when the user says 'remind me' or mentions a specific time they want to be notified.",
    parameters: {
      id:          { type: "string", description: "Short identifier in snake_case", required: true },
      content:     { type: "string", description: "What to be reminded about", required: true },
      reminder_at: { type: "string", description: "ISO datetime e.g. 2025-03-15T09:00:00", required: true },
    },
  },
  {
    name: "search_memory",
    description: "Search the user's knowledge graph for stored information. Use when the user asks about something they may have previously noted or stored.",
    parameters: {
      query: { type: "string", description: "Natural language search query", required: true },
      limit: { type: "number", description: "Max results to return (default 5)", required: false },
    },
  },
  {
    name: "get_briefing",
    description: "Retrieve today's AI-generated daily briefing for the user.",
    parameters: {},
  },
  {
    name: "ingest_url",
    description: "Fetch and store the content of a web page or YouTube video into the user's knowledge graph. Use when the user pastes a URL or asks AURA to read/learn from a link.",
    parameters: {
      url: { type: "string", description: "Full URL to ingest (https://...)", required: true },
    },
  },
  {
    name: "analyze_image",
    description: "Retrieve and summarize the AI-extracted content of a stored image node. Use when the user asks about an image they previously uploaded (e.g. 'what was in that screenshot?', 'describe the image I just shared').",
    parameters: {
      node_id: { type: "string", description: "The memory node id of the image (starts with 'img_')", required: true },
    },
  },
];

export function buildToolSystemPrompt(): string {
  const toolList = TOOL_REGISTRY.map(t => {
    const params = Object.entries(t.parameters)
      .map(([n, p]) => `    - ${n} (${p.type}${p.required ? "" : ", optional"}): ${p.description}`)
      .join("\n");
    return `### ${t.name}\n${t.description}${params ? `\nParams:\n${params}` : ""}`;
  }).join("\n\n");

  return `\n\nYou have access to these tools. Use them proactively whenever the user wants to CREATE, SAVE, SCHEDULE, REMIND, or SEARCH their knowledge graph.

To call a tool, output ONLY this with nothing before it:
<tool_call>{"name":"tool_name","args":{"key":"value"}}</tool_call>

If responding normally (no action needed), do NOT include any tool_call tag.

${toolList}`;
}

export async function executeTool(
  name: string,
  args: Record<string, any>,
  userId: string
): Promise<{ success: boolean; result: any; message: string }> {
  try {
    switch (name) {
      case "create_memory": {
        const { id, type, content } = args;
        const VALID_TYPES = ["person", "project", "idea", "event", "file"];
        if (!id?.trim() || !content?.trim() || !VALID_TYPES.includes(type)) {
          return { success: false, result: null, message: "Invalid params. type must be one of: person, project, idea, event, file" };
        }
        const cleanId = String(id).trim().slice(0, 80);
        const res = db.prepare(
          "INSERT OR IGNORE INTO memory_nodes (id, type, content, metadata, user_id) VALUES (?, ?, ?, '{}', ?)"
        ).run(cleanId, type, content.trim(), userId);
        if (res.changes > 0) {
          db.prepare("INSERT INTO notifications (id, user_id, type, title, body, link) VALUES (?, ?, ?, ?, ?, ?)")
            .run(`n_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, userId, "tool_action",
              "Memory saved", `"${cleanId}" added to your knowledge graph.`, "/memory");
          return { success: true, result: { id: cleanId, type, content }, message: `Memory node "${cleanId}" created.` };
        }
        return { success: false, result: null, message: `Node "${cleanId}" already exists in your graph.` };
      }

      case "create_task": {
        const { id, content, due_date } = args;
        if (!id?.trim() || !content?.trim()) {
          return { success: false, result: null, message: "id and content are required" };
        }
        const cleanId = String(id).trim().slice(0, 80);
        const metadata = due_date ? JSON.stringify({ due_date }) : "{}";
        const res = db.prepare(
          "INSERT OR IGNORE INTO memory_nodes (id, type, content, metadata, user_id, due_date) VALUES (?, 'task', ?, ?, ?, ?)"
        ).run(cleanId, content.trim(), metadata, userId, due_date ?? null);
        if (res.changes > 0) {
          db.prepare("INSERT INTO notifications (id, user_id, type, title, body, link) VALUES (?, ?, ?, ?, ?, ?)")
            .run(`n_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, userId, "tool_action",
              "Task created", `Task "${cleanId}" added.${due_date ? ` Due: ${due_date}` : ""}`, "/memory");
          return { success: true, result: { id: cleanId, type: "task", due_date: due_date ?? null }, message: `Task "${cleanId}" created${due_date ? ` (due ${due_date})` : ""}.` };
        }
        return { success: false, result: null, message: `Task "${cleanId}" already exists.` };
      }

      case "set_reminder": {
        const { id, content, reminder_at } = args;
        if (!id?.trim() || !content?.trim() || !reminder_at?.trim()) {
          return { success: false, result: null, message: "id, content, and reminder_at are required" };
        }
        const cleanId = String(id).trim().slice(0, 80);
        const metadata = JSON.stringify({ reminder_at });
        const res = db.prepare(
          "INSERT OR IGNORE INTO memory_nodes (id, type, content, metadata, user_id, reminder_at) VALUES (?, 'task', ?, ?, ?, ?)"
        ).run(cleanId, content.trim(), metadata, userId, reminder_at);
        if (res.changes > 0) {
          return { success: true, result: { id: cleanId, reminder_at }, message: `Reminder set for ${reminder_at}.` };
        }
        return { success: false, result: null, message: `Reminder "${cleanId}" already exists.` };
      }

      case "search_memory": {
        const { query, limit = 5 } = args;
        if (!query?.trim()) return { success: false, result: null, message: "query is required" };
        const allNodes = db.prepare(
          "SELECT id, type, content FROM memory_nodes WHERE user_id = ? ORDER BY created_at DESC LIMIT 200"
        ).all(userId) as any[];
        let results: any[] = [];
        if (isEmbedderReady() && allNodes.length > 0) {
          try {
            const qVec = await generateEmbedding(String(query));
            const embRows = db.prepare("SELECT node_id, embedding FROM node_embeddings WHERE user_id = ?").all(userId) as any[];
            const nodeMap = new Map(allNodes.map(n => [n.id, n]));
            results = embRows
              .map((r: any) => ({ node: nodeMap.get(r.node_id), score: cosineSimilarity(qVec, JSON.parse(r.embedding)) }))
              .filter((r: any) => r.node)
              .sort((a: any, b: any) => b.score - a.score)
              .slice(0, Math.min(Number(limit), 10))
              .map((r: any) => r.node);
          } catch { /* fall through to keyword search */ }
        }
        if (results.length === 0) {
          const words = String(query).toLowerCase().split(/\s+/).filter(w => w.length > 2);
          results = allNodes
            .filter(n => words.some(w => n.content.toLowerCase().includes(w) || n.id.toLowerCase().includes(w)))
            .slice(0, Number(limit));
        }
        return {
          success: true,
          result: results,
          message: results.length > 0 ? `Found ${results.length} relevant node(s).` : "No matching nodes found.",
        };
      }

      case "get_briefing": {
        const cached = db.prepare("SELECT data FROM briefing_cache WHERE user_id = ?").get(userId) as any;
        if (cached?.data) return { success: true, result: JSON.parse(cached.data), message: "Briefing retrieved." };
        return { success: false, result: null, message: "No briefing cached yet. Open the Daily Briefing page to generate one." };
      }

      case "ingest_url": {
        const { url } = args;
        if (!url?.trim()) return { success: false, result: null, message: "url is required" };
        try { new URL(url); } catch {
          return { success: false, result: null, message: "Invalid URL provided." };
        }
        const result = await ingestUrl(String(url).trim());
        const nodeId = deriveNodeId(String(url).trim(), result.title);
        const meta   = JSON.stringify({ url: String(url).trim(), source: result.source, title: result.title });

        const existing = db.prepare("SELECT id FROM memory_nodes WHERE id = ? AND user_id = ?").get(nodeId, userId);
        if (existing) {
          db.prepare("UPDATE memory_nodes SET content = ?, metadata = ? WHERE id = ? AND user_id = ?")
            .run(result.content, meta, nodeId, userId);
        } else {
          db.prepare("INSERT INTO memory_nodes (id, type, content, metadata, user_id) VALUES (?, 'file', ?, ?, ?)")
            .run(nodeId, result.content, meta, userId);
        }
        generateEmbedding(result.content).then(vec => {
          if (vec.length > 0) {
            db.prepare("INSERT OR REPLACE INTO node_embeddings (node_id, user_id, embedding) VALUES (?, ?, ?)")
              .run(nodeId, userId, JSON.stringify(vec));
          }
        }).catch(() => {});
        return { success: true, result: { nodeId, title: result.title, source: result.source }, message: `Ingested "${result.title}" as node \`${nodeId}\`.` };
      }

      case "analyze_image": {
        const { node_id } = args;
        if (!node_id?.trim()) return { success: false, result: null, message: "node_id is required" };
        const node = db.prepare("SELECT content, metadata FROM memory_nodes WHERE id = ? AND user_id = ?").get(String(node_id).trim(), userId) as any;
        if (!node) return { success: false, result: null, message: `Image node "${node_id}" not found.` };
        let meta: Record<string, any> = {};
        try { meta = JSON.parse(node.metadata || "{}"); } catch {}
        if (meta.subtype !== "image") return { success: false, result: null, message: `Node "${node_id}" is not an image.` };
        return {
          success: true,
          result: { node_id, content: node.content, imageUrl: meta.imageUrl },
          message: `Image content:\n\n${node.content}`,
        };
      }

      default:
        return { success: false, result: null, message: `Unknown tool: ${name}` };
    }
  } catch (err: any) {
    return { success: false, result: null, message: `Tool error: ${err?.message ?? "unknown"}` };
  }
}
