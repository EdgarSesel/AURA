import Groq from "groq-sdk";
import { db } from "../db.js";
import { GROQ_API_KEY, SMART_MODEL, FAST_MODEL, VISION_MODEL } from "../constants.js";
import { getApiKey, loadApiKeys } from "./apikeys.js";

// Load any DB-stored keys into cache at module init
loadApiKeys();

function makeGroqClient(): Groq {
  const key = getApiKey("groq") ?? GROQ_API_KEY;
  return new Groq({ apiKey: key });
}

let groq = makeGroqClient();

/** Call after saving new API keys to pick up the new credentials immediately. */
export function refreshLLMClients(): void {
  groq = makeGroqClient();
}

type Complexity = "low" | "medium" | "high";

interface CallLLMOpts {
  messages: Groq.Chat.ChatCompletionMessageParam[];
  complexity?: Complexity;
  maxTokens?: number;
  /** Override model selection entirely */
  model?: string;
}

// ── Token tracking ────────────────────────────────────────────────────────────

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function trackTokens(model: string, tokens: number) {
  if (tokens <= 0) return;
  const provider = model.includes("llama") ? "groq" : "other";
  const date = todayStr();
  db.prepare(`
    INSERT INTO api_quota (provider, date, tokens_used) VALUES (?, ?, ?)
    ON CONFLICT (provider, date) DO UPDATE SET tokens_used = tokens_used + excluded.tokens_used
  `).run(provider, date, tokens);
}

export function getQuotaStatus(): { provider: string; date: string; tokens_used: number }[] {
  return db
    .prepare("SELECT provider, date, tokens_used FROM api_quota WHERE date = ? ORDER BY tokens_used DESC")
    .all(todayStr()) as any[];
}

// ── Non-streaming call with fallback ─────────────────────────────────────────

export async function callLLM(opts: CallLLMOpts): Promise<Groq.Chat.ChatCompletion> {
  const { messages, complexity = "medium", maxTokens = 1024, model: override } = opts;
  const primary  = override ?? (complexity === "high" ? SMART_MODEL : FAST_MODEL);
  const fallback = FAST_MODEL;

  async function attempt(model: string) {
    const res = await groq.chat.completions.create({ model, messages, max_tokens: maxTokens, stream: false });
    trackTokens(model, res.usage?.total_tokens ?? 0);
    return res;
  }

  try {
    return await attempt(primary);
  } catch (err: any) {
    const status: number = err?.status ?? err?.response?.status ?? 0;
    if (primary !== fallback && (status === 429 || status === 503)) {
      console.warn(`[LLM Router] ${primary} rate-limited (${status}), falling back to ${fallback}`);
      return attempt(fallback);
    }
    throw err;
  }
}

// ── Streaming call with fallback ──────────────────────────────────────────────

export async function callLLMStream(
  opts: CallLLMOpts & { model?: string }
): Promise<AsyncIterable<Groq.Chat.ChatCompletionChunk>> {
  const { messages, complexity = "high", maxTokens = 2048, model: override } = opts;
  const primary  = override ?? (complexity === "high" ? SMART_MODEL : FAST_MODEL);
  const fallback = FAST_MODEL;

  async function attempt(model: string) {
    return groq.chat.completions.create({ model, messages, max_tokens: maxTokens, stream: true });
  }

  try {
    return await attempt(primary);
  } catch (err: any) {
    const status: number = err?.status ?? err?.response?.status ?? 0;
    if (primary !== fallback && (status === 429 || status === 503)) {
      console.warn(`[LLM Router] ${primary} rate-limited (${status}), falling back to ${fallback}`);
      return attempt(fallback);
    }
    throw err;
  }
}

// ── Vision call (image understanding) ─────────────────────────────────────────

/**
 * Analyze an image using a vision-capable LLM.
 * @param base64Image  Raw base64-encoded image data (no data URL prefix)
 * @param mimeType     e.g. "image/png", "image/jpeg"
 * @param prompt       Instruction to the model
 */
export async function callVisionLLM(
  base64Image: string,
  mimeType: string,
  prompt: string
): Promise<string> {
  const dataUrl = `data:${mimeType};base64,${base64Image}`;

  const res = await groq.chat.completions.create({
    model: VISION_MODEL,
    messages: [
      {
        role: "user",
        content: [
          { type: "image_url", image_url: { url: dataUrl } },
          { type: "text",      text: prompt },
        ] as any,
      },
    ],
    max_tokens: 1024,
    stream: false,
  });

  trackTokens(VISION_MODEL, res.usage?.total_tokens ?? 0);
  return res.choices[0]?.message?.content?.trim() ?? "";
}
