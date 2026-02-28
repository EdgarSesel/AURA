import { load } from "cheerio";
import { YoutubeTranscript } from "youtube-transcript";

export interface IngestResult {
  title: string;
  content: string;
  source: "youtube" | "web";
  url: string;
}

// ── YouTube helpers ────────────────────────────────────────────────────────────

function extractYouTubeId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname === "youtu.be") return u.pathname.slice(1);
    if (u.hostname.includes("youtube.com")) return u.searchParams.get("v");
    return null;
  } catch {
    return null;
  }
}

async function ingestYouTube(videoId: string, url: string): Promise<IngestResult> {
  const segments = await YoutubeTranscript.fetchTranscript(videoId);
  const transcript = segments.map(s => s.text).join(" ").slice(0, 12000);
  return {
    title: `YouTube: ${videoId}`,
    content: `Transcript (${videoId}):\n${transcript}`,
    source: "youtube",
    url,
  };
}

// ── Web URL helpers ────────────────────────────────────────────────────────────

async function ingestWebUrl(url: string): Promise<IngestResult> {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; AURA-Bot/1.0)" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);

  const html = await res.text();
  const $ = load(html);

  // Remove noise
  $("script, style, noscript, nav, footer, header, aside, [role=banner], [role=navigation], [role=complementary]").remove();

  const title = $("title").first().text().trim()
    || $("h1").first().text().trim()
    || new URL(url).hostname;

  // Prefer article/main content, fall back to body
  const mainEl = $("article, main, [role=main], .content, .post-content, #content").first();
  const rawText = (mainEl.length ? mainEl : $("body")).text();
  const content = rawText.replace(/\s+/g, " ").trim().slice(0, 12000);

  return { title, content, source: "web", url };
}

// ── Public API ─────────────────────────────────────────────────────────────────

export async function ingestUrl(url: string): Promise<IngestResult> {
  const videoId = extractYouTubeId(url);
  if (videoId) return ingestYouTube(videoId, url);
  return ingestWebUrl(url);
}

/** Derive a short, slug-safe node ID from a URL and its extracted title. */
export function deriveNodeId(url: string, title: string): string {
  const base = title.length > 4 ? title : new URL(url).hostname;
  return base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60)
    || `url_${Date.now()}`;
}
