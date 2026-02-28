import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import {
  PROVIDERS,
  type Provider,
  setApiKey,
  deleteApiKey,
  getConfiguredProviders,
} from "../lib/apikeys.js";
import { refreshLLMClients } from "../lib/llm-router.js";

export const apiKeysRouter = Router();
apiKeysRouter.use(authenticate);

// ── GET /api/admin/api-keys — which providers have a key stored ───────────────

apiKeysRouter.get("/admin/api-keys", (_req, res) => {
  res.json(getConfiguredProviders());
});

// ── POST /api/admin/api-keys — save one or more keys ─────────────────────────

apiKeysRouter.post("/admin/api-keys", (req: any, res) => {
  const body = req.body ?? {};
  let changed = false;

  for (const provider of PROVIDERS) {
    const value = body[provider];
    if (value === undefined) continue;         // not included in request — leave alone
    if (value === "" || value === null) {
      deleteApiKey(provider as Provider);
    } else {
      setApiKey(provider as Provider, String(value).trim());
    }
    changed = true;
  }

  if (changed) refreshLLMClients();

  res.json({ ok: true, configured: getConfiguredProviders() });
});

// ── DELETE /api/admin/api-keys/:provider — remove one key ────────────────────

apiKeysRouter.delete("/admin/api-keys/:provider", (req: any, res) => {
  const p = req.params.provider as Provider;
  if (!(PROVIDERS as readonly string[]).includes(p)) {
    return res.status(400).json({ error: "Unknown provider" });
  }
  deleteApiKey(p);
  refreshLLMClients();
  res.json({ ok: true, configured: getConfiguredProviders() });
});
