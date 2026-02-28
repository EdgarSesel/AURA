/**
 * AURA Email Integration — Phase E2
 *
 * Connects to IMAP mailboxes, fetches recent messages, extracts action items
 * via LLM, and stores them as memory nodes (type = 'email').
 *
 * Passwords are AES-256-GCM encrypted at rest using a key derived from JWT_SECRET.
 */

import crypto from "crypto";
import { ImapFlow } from "imapflow";
import { db } from "../db.js";
import { callLLM } from "./llm-router.js";
import { generateEmbedding } from "../../embeddings.js";
import { JWT_SECRET } from "../constants.js";

// ── Encryption helpers ────────────────────────────────────────────────────────

/** 32-byte key derived from the app secret — consistent across restarts. */
const ENC_KEY = crypto.createHash("sha256").update(JWT_SECRET).digest();

export function encryptPassword(plain: string): string {
  const iv  = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", ENC_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64");
}

export function decryptPassword(encoded: string): string {
  const buf  = Buffer.from(encoded, "base64");
  const iv   = buf.subarray(0, 12);
  const tag  = buf.subarray(12, 28);
  const data = buf.subarray(28);
  const decipher = crypto.createDecipheriv("aes-256-gcm", ENC_KEY, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

// ── IMAP helpers ──────────────────────────────────────────────────────────────

/** Strip HTML tags from a string — used to extract readable text from HTML emails. */
function stripHtml(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s{3,}/g, "\n\n")
    .trim()
    .slice(0, 4000);
}

export interface FetchedEmail {
  messageId: string;
  subject: string;
  from: string;
  date: string;
  textContent: string;
}

/**
 * Connect to IMAP and fetch the most recent `limit` unseen messages.
 * Returns them as structured objects with plain-text body.
 */
export async function fetchRecentEmails(
  host: string,
  port: number,
  username: string,
  password: string,
  limit = 20
): Promise<FetchedEmail[]> {
  const client = new ImapFlow({
    host,
    port,
    secure: port === 993,
    auth: { user: username, pass: password },
    logger: false,
  });

  await client.connect();
  const results: FetchedEmail[] = [];

  try {
    const lock = await client.getMailboxLock("INBOX");
    try {
      // Get UIDs of last `limit` messages (newest first)
      const uidResult = await client.search({ seen: false }, { uid: true });
      const uids = Array.isArray(uidResult) ? uidResult : [];
      const slice = uids.slice(-limit).reverse(); // newest first

      if (slice.length === 0) return results;

      for await (const msg of client.fetch(
        slice.map(String).join(","),
        { envelope: true, bodyStructure: true, source: true },
        { uid: true }
      )) {
        const subject     = msg.envelope?.subject ?? "(no subject)";
        const fromAddr    = msg.envelope?.from?.[0];
        const from        = fromAddr
          ? `${fromAddr.name ?? ""} <${(fromAddr as any).address ?? (fromAddr as any).mailbox ?? ""}>`.trim()
          : "unknown";
        const date        = msg.envelope?.date?.toISOString() ?? new Date().toISOString();
        const messageId   = msg.envelope?.messageId ?? `${date}-${from}`;

        // Extract plain text from source
        let textContent = "";
        if (msg.source) {
          const raw = msg.source.toString();
          // Quick heuristic: find text/plain section or fall back to stripping HTML
          const plainMatch = raw.match(/Content-Type: text\/plain[\s\S]*?\r?\n\r?\n([\s\S]*?)(?=\r?\n--|\r?\n\r?\nContent-Type:|$)/i);
          if (plainMatch?.[1]) {
            textContent = plainMatch[1].replace(/=\r?\n/g, "").trim().slice(0, 4000);
          } else {
            const htmlMatch = raw.match(/Content-Type: text\/html[\s\S]*?\r?\n\r?\n([\s\S]*?)(?=\r?\n--|\r?\n\r?\nContent-Type:|$)/i);
            textContent = htmlMatch?.[1] ? stripHtml(htmlMatch[1]) : raw.slice(0, 2000);
          }
        }

        results.push({ messageId, subject, from, date, textContent });
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout();
  }

  return results;
}

// ── LLM extraction ────────────────────────────────────────────────────────────

export interface EmailAnalysis {
  summary: string;
  action_items: string[];
  follow_ups: string[];
  important_contacts: string[];
  priority: "high" | "medium" | "low";
}

/** Ask the LLM to extract actionable intelligence from an email. */
export async function extractActionItems(
  subject: string,
  from: string,
  body: string
): Promise<EmailAnalysis> {
  const response = await callLLM({
    complexity: "medium",
    messages: [
      {
        role: "system",
        content:
          "You are an AI assistant that extracts actionable information from emails. Respond only with valid JSON.",
      },
      {
        role: "user",
        content: `Analyze this email and extract actionable information.

FROM: ${from}
SUBJECT: ${subject}
BODY:
${body.slice(0, 2000)}

Return JSON with this structure (no markdown, just JSON):
{
  "summary": "1-2 sentence summary",
  "action_items": ["specific thing to do", ...],
  "follow_ups": ["question or follow-up needed", ...],
  "important_contacts": ["Name <email> — reason", ...],
  "priority": "high|medium|low"
}`,
      },
    ],
    maxTokens: 400,
  });

  const raw = response.choices[0]?.message?.content?.trim() ?? "{}";
  const cleaned = raw.replace(/^```(?:json)?\n?|\n?```$/gm, "").trim();
  try {
    return JSON.parse(cleaned) as EmailAnalysis;
  } catch {
    return {
      summary: subject,
      action_items: [],
      follow_ups: [],
      important_contacts: [],
      priority: "medium",
    };
  }
}

// ── Node persistence ──────────────────────────────────────────────────────────

/**
 * Process a list of fetched emails for a user:
 * - Skip already-stored message IDs
 * - Run LLM extraction
 * - Upsert as memory nodes (type = 'email')
 * - Queue embeddings
 * Returns count of newly created nodes.
 */
export async function processEmails(
  userId: string,
  emails: FetchedEmail[]
): Promise<number> {
  let created = 0;

  for (const email of emails) {
    // Derive a stable node id from message-id
    const nodeId = "email_" + crypto
      .createHash("md5")
      .update(email.messageId)
      .digest("hex")
      .slice(0, 16);

    // Skip if already stored
    const existing = db
      .prepare("SELECT id FROM memory_nodes WHERE id = ? AND user_id = ?")
      .get(nodeId, userId);
    if (existing) continue;

    let analysis: EmailAnalysis;
    try {
      analysis = await extractActionItems(email.subject, email.from, email.textContent);
    } catch {
      analysis = {
        summary: email.subject,
        action_items: [],
        follow_ups: [],
        important_contacts: [],
        priority: "medium",
      };
    }

    const content = [
      `# ${email.subject}`,
      ``,
      `**From:** ${email.from}`,
      `**Date:** ${new Date(email.date).toLocaleString()}`,
      ``,
      `## Summary`,
      analysis.summary,
      analysis.action_items.length
        ? `\n## Action Items\n${analysis.action_items.map(a => `- ${a}`).join("\n")}`
        : "",
      analysis.follow_ups.length
        ? `\n## Follow-ups\n${analysis.follow_ups.map(f => `- ${f}`).join("\n")}`
        : "",
      ``,
      `## Original`,
      email.textContent.slice(0, 800),
    ]
      .join("\n")
      .trim();

    const metadata = JSON.stringify({
      from: email.from,
      subject: email.subject,
      date: email.date,
      message_id: email.messageId,
      priority: analysis.priority,
      action_items: analysis.action_items,
      follow_ups: analysis.follow_ups,
      important_contacts: analysis.important_contacts,
    });

    db.prepare(
      "INSERT OR IGNORE INTO memory_nodes (id, type, content, metadata, user_id) VALUES (?, ?, ?, ?, ?)"
    ).run(nodeId, "email", content, metadata, userId);

    created++;

    // Queue embedding
    generateEmbedding(`[email] ${email.subject}: ${analysis.summary}`)
      .then(vec =>
        db
          .prepare(
            "INSERT OR REPLACE INTO node_embeddings (node_id, user_id, embedding) VALUES (?, ?, ?)"
          )
          .run(nodeId, userId, JSON.stringify(vec))
      )
      .catch(() => {});
  }

  // Update last_sync timestamp
  db.prepare("UPDATE email_config SET last_sync = ? WHERE user_id = ?").run(
    new Date().toISOString(),
    userId
  );

  return created;
}

// ── Draft reply helper ────────────────────────────────────────────────────────

/** Given an email node id and user context, draft a reply. */
export async function draftReply(
  userId: string,
  emailNodeId: string
): Promise<string> {
  const node = db
    .prepare("SELECT content, metadata FROM memory_nodes WHERE id = ? AND user_id = ?")
    .get(emailNodeId, userId) as any;
  if (!node) throw new Error("Email node not found");

  // Grab recent user context for personalisation
  const recentNodes = db
    .prepare(
      "SELECT type, content FROM memory_nodes WHERE user_id = ? AND type != 'email' ORDER BY created_at DESC LIMIT 5"
    )
    .all(userId) as any[];

  const contextSummary = recentNodes
    .map(n => `[${n.type}] ${n.content.slice(0, 100)}`)
    .join("\n");

  const response = await callLLM({
    complexity: "high",
    messages: [
      {
        role: "system",
        content:
          "You are AURA, an AI personal assistant. Draft a professional and concise email reply on behalf of the user. Only output the reply body — no subject line, no greeting headers.",
      },
      {
        role: "user",
        content: `Draft a reply to this email.

EMAIL CONTENT:
${node.content.slice(0, 1500)}

USER CONTEXT (recent memory):
${contextSummary}

Write a natural, professional reply. Be concise.`,
      },
    ],
    maxTokens: 500,
  });

  return response.choices[0]?.message?.content?.trim() ?? "";
}
