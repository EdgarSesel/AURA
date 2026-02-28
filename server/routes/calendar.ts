import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { crudLimiter } from "../middleware/rateLimit.js";
import {
  isCalendarConfigured,
  isConnected,
  getAuthUrl,
  handleCallback,
  getEvents,
  disconnectCalendar,
} from "../lib/google-calendar.js";

export const calendarRouter = Router();

// ── Status: is calendar configured + connected? ───────────────────────────────

calendarRouter.get("/status", authenticate, crudLimiter, (req: any, res) => {
  res.json({
    configured: isCalendarConfigured(),
    connected: isConnected(req.user.id),
  });
});

// ── Generate Google OAuth consent URL ────────────────────────────────────────

calendarRouter.get("/auth-url", authenticate, crudLimiter, (req: any, res) => {
  if (!isCalendarConfigured()) {
    return res.status(503).json({ error: "Google Calendar credentials not configured on this server." });
  }
  const url = getAuthUrl(req.user.id);
  res.json({ url });
});

// ── OAuth callback (no auth middleware — this comes from Google) ──────────────

calendarRouter.get("/callback", async (req, res) => {
  const { state, code, error } = req.query as Record<string, string>;

  if (error || !state || !code) {
    return res.redirect("/?calendar_error=access_denied");
  }

  try {
    const userId = await handleCallback(state, code);
    if (!userId) return res.redirect("/?calendar_error=invalid_state");
    // Redirect back to settings so user can see "Connected"
    res.redirect("/settings?calendar_connected=1");
  } catch (err) {
    console.error("[Calendar] OAuth callback error:", err);
    res.redirect("/?calendar_error=token_exchange_failed");
  }
});

// ── Get upcoming events ───────────────────────────────────────────────────────

calendarRouter.get("/events", authenticate, crudLimiter, async (req: any, res) => {
  if (!isConnected(req.user.id)) {
    return res.json({ events: [], connected: false });
  }
  try {
    const days = Math.min(30, Math.max(1, Number(req.query.days) || 7));
    const events = await getEvents(req.user.id, days);
    res.json({ events, connected: true });
  } catch (err: any) {
    console.error("[Calendar] getEvents error:", err);
    // Token may have been revoked — disconnect gracefully
    if (err?.code === 401 || err?.status === 401) {
      disconnectCalendar(req.user.id);
      return res.json({ events: [], connected: false, error: "Calendar access revoked. Please reconnect." });
    }
    res.json({ events: [], connected: true, error: "Failed to fetch events." });
  }
});

// ── Disconnect ────────────────────────────────────────────────────────────────

calendarRouter.delete("/disconnect", authenticate, crudLimiter, (req: any, res) => {
  disconnectCalendar(req.user.id);
  res.json({ status: "ok" });
});
