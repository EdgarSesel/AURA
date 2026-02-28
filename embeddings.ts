/**
 * AURA Semantic Embeddings
 * Uses @xenova/transformers (all-MiniLM-L6-v2, ~22MB quantized)
 * to generate 384-dimensional sentence embeddings locally.
 * Vectors are stored as JSON text in SQLite — no external vector store needed.
 */
import { pipeline, env } from "@xenova/transformers";

// Cache models inside the project's data directory so they persist alongside the DB
env.cacheDir = "./data/models";
// No remote model fetching in prod — uncomment to enforce:
// env.allowRemoteModels = false;

let _extractor: any = null;
let _loading = false;
let _loadPromise: Promise<void> | null = null;

/** Load the embedding model once and cache it. Safe to call concurrently. */
export async function initEmbedder(): Promise<void> {
  if (_extractor) return;
  if (_loadPromise) return _loadPromise;

  _loadPromise = (async () => {
    _loading = true;
    try {
      console.log("[AURA] Loading embedding model (first run downloads ~22 MB)...");
      _extractor = await pipeline(
        "feature-extraction",
        "Xenova/all-MiniLM-L6-v2",
        { quantized: true }
      );
      console.log("[AURA] Embedding model ready.");
    } catch (err) {
      console.error("[AURA] Embedding model failed to load:", err);
      _extractor = null;
    } finally {
      _loading = false;
    }
  })();

  return _loadPromise;
}

/**
 * Generate a 384-dim embedding for a piece of text.
 * Truncates to 512 chars to stay within model token limits.
 * Throws if the model isn't available.
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  await initEmbedder();
  if (!_extractor) throw new Error("Embedding model unavailable");
  const result = await _extractor(text.slice(0, 512), {
    pooling: "mean",
    normalize: true,
  });
  return Array.from(result.data) as number[];
}

/**
 * Cosine similarity between two normalized vectors.
 * Since all-MiniLM outputs L2-normalized vectors, this is just the dot product.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}

/** Returns true if the embedding model has loaded successfully. */
export function isEmbedderReady(): boolean {
  return _extractor !== null;
}
