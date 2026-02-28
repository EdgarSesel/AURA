import { Router } from "express";
import type { ChatCompletionMessageParam } from "groq-sdk/resources/chat/completions.js";
import { db } from "../db.js";
import { authenticate } from "../middleware/auth.js";
import { aiLimiter } from "../middleware/rateLimit.js";
import { callLLM, callLLMStream } from "../lib/llm-router.js";
import { SMART_MODEL } from "../constants.js";
import { generateEmbedding, cosineSimilarity, isEmbedderReady } from "../../embeddings.js";
import { buildToolSystemPrompt, executeTool } from "../lib/tools.js";
import { getFocusModeAddition } from "../lib/focus-modes.js";
import { isConnected, getEvents } from "../lib/google-calendar.js";
import { sendPushNotification } from "../lib/web-push.js";
import { getWeather } from "../lib/weather.js";

export const chatRouter = Router();

// ── Memory extraction helper (runs after chat response is sent) ───────────────

async function extractAndStoreMemory(userId: string, userMsg: string, aiMsg: string) {
  const existing = db.prepare("SELECT id FROM memory_nodes WHERE user_id = ?").all(userId).map((r: any) => r.id);

  const resp = await callLLM({
    complexity: "low",
    messages: [{
      role: "user",
      content: `From this conversation excerpt, extract up to 2 NEW entities (people, projects, ideas, or tasks) worth remembering. Do NOT include entities that are already tracked: ${existing.slice(0, 30).join(", ")}.

User: ${userMsg.slice(0, 400)}
Assistant: ${aiMsg.slice(0, 400)}

Return a JSON array (can be empty []). Each item: {"id":"<short unique name>","type":"person|project|idea|task","content":"<one sentence description>"}. No markdown.`,
    }],
    maxTokens: 200,
  });

  const raw = resp.choices[0]?.message?.content?.trim() ?? "";
  const cleaned = raw.replace(/^```(?:json)?\n?|\n?```$/gm, "").trim();
  let items: { id: string; type: string; content: string }[] = [];
  try { items = JSON.parse(cleaned); } catch { return; }
  if (!Array.isArray(items) || items.length === 0) return;

  const VALID_TYPES = ["person", "project", "idea", "task", "event"];
  const insertNode = db.prepare("INSERT OR IGNORE INTO memory_nodes (id, type, content, metadata, user_id) VALUES (?, ?, ?, '{}', ?)");
  const insertNote = db.prepare("INSERT INTO notifications (id, user_id, type, title, body, link) VALUES (?, ?, ?, ?, ?, ?)");

  for (const item of items.slice(0, 2)) {
    if (!item.id?.trim() || !item.content?.trim()) continue;
    if (!VALID_TYPES.includes(item.type)) continue;
    const id = item.id.trim().slice(0, 80);
    const result = insertNode.run(id, item.type, item.content.trim(), userId);
    if (result.changes > 0) {
      const notifBody = `"${id}" added to your knowledge graph from a conversation.`;
      insertNote.run(`n_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, userId, "extraction",
        "New memory saved", notifBody, "/memory");
      sendPushNotification(userId, { title: "Memory saved", body: notifBody, link: "/memory" }).catch(() => {});
    }
  }
}

chatRouter.post("/chat", authenticate, aiLimiter, async (req: any, res) => {
  const { message, sessionId, isFirstMessage } = req.body;
  if (!message?.trim() || !sessionId?.trim()) {
    return res.status(400).json({ error: "message and sessionId are required" });
  }
  const userId = req.user.id;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const send    = (data: object) => res.write(`data: ${JSON.stringify(data)}\n\n`);
  const thoughtLog: string[] = [];
  const thought = (content: string) => { thoughtLog.push(content); send({ type: "thought", content }); };
  let fullText = "";

  try {
    const session = db.prepare("SELECT name, focus FROM sessions WHERE id = ? AND user_id = ?").get(sessionId, userId) as any;
    const sessionName = session?.name ?? "New Chat";

    // 1. Semantic RAG
    thought("Searching memory…");
    const allNodes = db.prepare(
      "SELECT id, type, content FROM memory_nodes WHERE user_id = ? ORDER BY created_at DESC LIMIT 200"
    ).all(userId) as any[];

    let relevantNodes: any[] = [];

    if (isEmbedderReady() && allNodes.length > 0) {
      try {
        const queryVector = await generateEmbedding(message);
        const embRows = db.prepare("SELECT node_id, embedding FROM node_embeddings WHERE user_id = ?").all(userId) as any[];
        if (embRows.length > 0) {
          const nodeMap = new Map(allNodes.map(n => [n.id, n]));
          relevantNodes = embRows
            .map((row: any) => ({ node: nodeMap.get(row.node_id), score: cosineSimilarity(queryVector, JSON.parse(row.embedding)) }))
            .filter(r => r.node)
            .sort((a, b) => b.score - a.score)
            .slice(0, 8)
            .map(r => r.node);
          if (relevantNodes.length > 0) thought(`Loaded ${relevantNodes.length} semantically relevant memory nodes.`);
        }
      } catch (err) {
        console.error("[AURA] Semantic search failed, falling back:", err);
      }
    }

    if (relevantNodes.length === 0 && allNodes.length > 0) {
      const words = message.toLowerCase().split(/\s+/).filter((w: string) => w.length > 3);
      relevantNodes = words.length > 0
        ? allNodes.filter(n => words.some((w: string) => n.id.toLowerCase().includes(w) || n.content.toLowerCase().includes(w))).slice(0, 8)
        : allNodes.slice(0, 5);
      if (relevantNodes.length > 0) thought(`Loaded ${relevantNodes.length} memory nodes (keyword match).`);
    }

    // 2. User profile
    const profileRows = db.prepare("SELECT key, value FROM user_profile WHERE user_id = ?").all(userId) as any[];
    const profile: Record<string, string> = Object.fromEntries(profileRows.map((r: any) => [r.key, r.value]));

    // 3. Conversation history (last 10)
    const historyRows = db.prepare(
      "SELECT role, content FROM conversations WHERE session_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 10"
    ).all(sessionId, userId) as any[];
    const history = (historyRows as any[]).reverse();

    // 4. Build system prompt
    const modelSetting = db.prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'model'").get(userId) as any;
    const activeModel = modelSetting?.value ?? SMART_MODEL;

    let systemPrompt = `You are AURA, a personal AI intelligence layer and second brain.\nToday: ${new Date().toLocaleDateString()}.`;

    const profileParts: string[] = [];
    if (profile.name)             profileParts.push(`User's name: ${profile.name}`);
    if (profile.comm_style)       profileParts.push(`Communication style: ${profile.comm_style}`);
    if (profile.decision_pattern) profileParts.push(`Decision pattern: ${profile.decision_pattern}`);
    if (profile.risk_tolerance)   profileParts.push(`Risk tolerance: ${profile.risk_tolerance}`);
    if (profile.primary_goal)     profileParts.push(`Primary goal: ${profile.primary_goal}`);
    if (profile.bio)              profileParts.push(`About the user: ${profile.bio}`);
    if (profileParts.length > 0) {
      systemPrompt += `\n\nUser context:\n${profileParts.map(p => `- ${p}`).join("\n")}`;
      thought("Loaded user profile.");
    }

    if (relevantNodes.length > 0) {
      systemPrompt += `\n\nRelevant knowledge graph context:\n${relevantNodes.map((n: any) => `- [${n.type}] ${n.id}: ${n.content}`).join("\n")}`;
    }

    // 5. Calendar events (if connected)
    if (isConnected(userId)) {
      try {
        const calEvents = await getEvents(userId, 1); // today only for chat context
        if (calEvents.length > 0) {
          systemPrompt += `\n\nToday's calendar events:\n${calEvents.map(e => `- ${e.start}: ${e.summary}${e.location ? ` @ ${e.location}` : ""}`).join("\n")}`;
          thought(`Loaded ${calEvents.length} calendar event(s).`);
        }
      } catch { /* non-critical */ }
    }

    // 5b. Weather context
    try {
      const weather = await getWeather(userId);
      if (weather) {
        systemPrompt += `\n\nCurrent weather in ${weather.city}: ${weather.temp}°C, ${weather.description} (feels like ${weather.feels_like}°C).`;
        thought(`Weather: ${weather.temp}°C, ${weather.description}`);
      }
    } catch { /* non-critical */ }

    // 5c. Mood context
    try {
      const mood = db.prepare("SELECT mood, energy, note FROM mood_log WHERE user_id = ? ORDER BY created_at DESC LIMIT 1").get(userId) as any;
      if (mood) {
        systemPrompt += `\n\nUser's current mood: ${mood.mood}${mood.energy ? `, energy level ${mood.energy}/5` : ''}${mood.note ? ` — "${mood.note}"` : ''}. Adapt your tone accordingly (concise when tired/stressed, exploratory when energized).`;
      }
    } catch { /* non-critical */ }

    // 5d. Habit streaks
    try {
      const today = new Date().toISOString().slice(0, 10);
      const habits = db.prepare("SELECT id, name FROM habits WHERE user_id = ?").all(userId) as any[];
      if (habits.length > 0) {
        const streakLines: string[] = [];
        for (const h of habits) {
          const rows = db.prepare(
            "SELECT completed_date FROM habit_completions WHERE habit_id = ? AND user_id = ? ORDER BY completed_date DESC LIMIT 30"
          ).all(h.id, userId) as any[];
          const completedToday = rows.length > 0 && rows[0].completed_date === today;
          let streak = 0;
          if (rows.length > 0) {
            const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
            if (rows[0].completed_date === today || rows[0].completed_date === yesterday) {
              streak = 1;
              for (let i = 1; i < rows.length; i++) {
                const diff = Math.round(
                  (new Date(rows[i - 1].completed_date).getTime() - new Date(rows[i].completed_date).getTime()) / 86_400_000
                );
                if (diff === 1) streak++; else break;
              }
            }
          }
          streakLines.push(`- "${h.name}": ${streak} day streak${completedToday ? " ✓ done today" : " (not yet done today)"}`);
        }
        systemPrompt += `\n\nUser's habits:\n${streakLines.join("\n")}\nMention streaks when relevant (celebrate milestones, gently encourage incomplete habits).`;
      }
    } catch { /* non-critical */ }

    // 6. Focus mode addition
    const focusAddition = getFocusModeAddition(session?.focus);
    if (focusAddition) {
      systemPrompt += focusAddition;
      thought(`Focus mode: ${session.focus}`);
    }

    // 6. Tool system prompt
    systemPrompt += buildToolSystemPrompt();
    systemPrompt += "\n\nBe helpful, concise, and precise. Use markdown for structure when it helps. Match the user's communication style.";

    // 7. Messages array
    const messages: ChatCompletionMessageParam[] = [
      { role: "system", content: systemPrompt },
      ...history.map((h: any) => ({
        role: (h.role === "model" ? "assistant" : "user") as "assistant" | "user",
        content: h.content as string,
      })),
      { role: "user", content: message },
    ];

    // 8. Two-pass tool-aware LLM call
    // First pass: non-streaming to detect tool calls
    thought("Reasoning…");
    const firstPass = await callLLM({ messages, model: activeModel, maxTokens: 1024 });
    const firstText = firstPass.choices[0]?.message?.content?.trim() ?? "";

    const toolCallMatch = firstText.match(/<tool_call>([\s\S]*?)<\/tool_call>/);

    if (toolCallMatch) {
      let toolName = "";
      let toolArgs: Record<string, any> = {};
      try {
        const parsed = JSON.parse(toolCallMatch[1]);
        toolName = parsed.name ?? "";
        toolArgs = parsed.args ?? {};
      } catch { /* malformed JSON — treat as regular text */ }

      if (toolName) {
        send({ type: "tool_call", name: toolName, args: toolArgs });
        thought(`Running action: ${toolName}…`);

        const toolResult = await executeTool(toolName, toolArgs, userId);
        send({ type: "tool_result", name: toolName, success: toolResult.success, message: toolResult.message });
        thought(toolResult.success ? `✓ ${toolResult.message}` : `✗ ${toolResult.message}`);

        // Second pass: stream the natural language response with tool context injected
        const toolContext = `Tool "${toolName}" ${toolResult.success ? "succeeded" : "failed"}: ${toolResult.message}. Result: ${JSON.stringify(toolResult.result ?? {})}`;
        const secondMessages: ChatCompletionMessageParam[] = [
          ...messages,
          { role: "assistant", content: firstText },
          { role: "user", content: `[Tool executed] ${toolContext}\n\nNow give the user a brief, friendly response confirming what was done.` },
        ];
        const stream = await callLLMStream({ messages: secondMessages, model: activeModel, maxTokens: 512 });
        for await (const chunk of stream) {
          const content = chunk.choices[0]?.delta?.content;
          if (content) { fullText += content; send({ type: "chunk", content }); }
        }
      } else {
        // Malformed tool call tag — strip it and emit the surrounding text
        fullText = firstText.replace(/<tool_call>[\s\S]*?<\/tool_call>/g, "").trim();
        if (fullText) send({ type: "chunk", content: fullText });
      }
    } else {
      // No tool call — emit the first response directly (avoids a second API call)
      fullText = firstText;
      send({ type: "chunk", content: firstText });
    }

    const finalText = fullText || "I've processed your request.";
    const messageId = `${Date.now() + 1}`;
    db.prepare("INSERT INTO conversations (id, session_id, role, content, thought_log, user_id) VALUES (?, ?, ?, ?, ?, ?)")
      .run(messageId, sessionId, "model", finalText, JSON.stringify(thoughtLog), userId);

    // 9. Auto-rename session after first message
    let generatedTitle: string | undefined;
    if (isFirstMessage && sessionName === "New Chat") {
      try {
        const titleResp = await callLLM({
          complexity: "low",
          messages: [{ role: "user", content: `User: ${message}\nAssistant: ${finalText}\n\nGenerate a 3-4 word title for this conversation. Return only the title, nothing else.` }],
          maxTokens: 20,
        });
        const title = titleResp.choices[0]?.message?.content?.trim().replace(/^["']+|["']+$/g, "") ?? "";
        if (title && title !== "New Chat") {
          db.prepare("UPDATE sessions SET name = ? WHERE id = ? AND user_id = ?").run(title, sessionId, userId);
          generatedTitle = title;
        }
      } catch { /* non-critical */ }
    }

    const usedNodes = relevantNodes.map((n: any) => ({ id: n.id, type: n.type }));
    send({ type: "done", messageId, thoughtLog, fullText: finalText, title: generatedTitle, usedNodes });

    // 10. Conversation-to-memory extraction (fire-and-forget, non-blocking)
    const autoSaveSetting = db.prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'autoSave'").get(userId) as any;
    if (autoSaveSetting?.value !== "false") {
      extractAndStoreMemory(userId, message, finalText).catch(() => { /* non-critical */ });
    }

  } catch (err) {
    console.error("Chat stream error:", err);
    send({ type: "error", message: "An error occurred while processing your request." });
  } finally {
    res.end();
  }
});
