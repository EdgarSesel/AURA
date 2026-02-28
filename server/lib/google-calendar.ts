import { google } from "googleapis";
import { db } from "../db.js";
import { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI } from "../constants.js";

// ── Check whether Google Calendar is configured ───────────────────────────────

export function isCalendarConfigured(): boolean {
  return Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET);
}

// ── Build an OAuth2 client ────────────────────────────────────────────────────

function makeOAuthClient() {
  return new google.auth.OAuth2(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI);
}

// ── Step 1: generate the consent URL + store state token ─────────────────────

export function getAuthUrl(userId: string): string {
  const oauth2Client = makeOAuthClient();
  const state = `${userId}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  // Store state → userId mapping (expires in 10 minutes)
  db.prepare("INSERT OR REPLACE INTO oauth_state (state, user_id) VALUES (?, ?)").run(state, userId);

  return oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",          // force refresh_token every time
    scope: ["https://www.googleapis.com/auth/calendar.readonly"],
    state,
  });
}

// ── Step 2: handle callback, store tokens ─────────────────────────────────────

export async function handleCallback(state: string, code: string): Promise<string | null> {
  // Validate state token
  const row = db.prepare("SELECT user_id FROM oauth_state WHERE state = ?").get(state) as any;
  if (!row) return null;

  const userId = row.user_id as string;
  db.prepare("DELETE FROM oauth_state WHERE state = ?").run(state);

  const oauth2Client = makeOAuthClient();
  const { tokens } = await oauth2Client.getToken(code);

  db.prepare(`
    INSERT OR REPLACE INTO oauth_tokens (user_id, provider, access_token, refresh_token, expires_at, scope)
    VALUES (?, 'google', ?, ?, ?, ?)
  `).run(
    userId,
    tokens.access_token ?? "",
    tokens.refresh_token ?? null,
    tokens.expiry_date ? new Date(tokens.expiry_date).toISOString() : null,
    tokens.scope ?? null,
  );

  return userId;
}

// ── Check if a user has connected Google Calendar ────────────────────────────

export function isConnected(userId: string): boolean {
  const row = db.prepare(
    "SELECT access_token FROM oauth_tokens WHERE user_id = ? AND provider = 'google'"
  ).get(userId) as any;
  return Boolean(row?.access_token);
}

// ── Disconnect ────────────────────────────────────────────────────────────────

export function disconnectCalendar(userId: string): void {
  db.prepare("DELETE FROM oauth_tokens WHERE user_id = ? AND provider = 'google'").run(userId);
}

// ── Fetch upcoming events ─────────────────────────────────────────────────────

export interface CalendarEvent {
  id: string;
  summary: string;
  start: string;    // human-readable e.g. "10:30 AM" or "Mar 15"
  startIso: string; // ISO datetime
  location?: string;
  allDay: boolean;
}

export async function getEvents(userId: string, days = 7): Promise<CalendarEvent[]> {
  const tokenRow = db.prepare(
    "SELECT access_token, refresh_token, expires_at FROM oauth_tokens WHERE user_id = ? AND provider = 'google'"
  ).get(userId) as any;

  if (!tokenRow?.access_token) return [];

  const oauth2Client = makeOAuthClient();
  oauth2Client.setCredentials({
    access_token: tokenRow.access_token,
    refresh_token: tokenRow.refresh_token,
    expiry_date: tokenRow.expires_at ? new Date(tokenRow.expires_at).getTime() : undefined,
  });

  // Auto-refresh tokens and persist updated ones
  oauth2Client.on("tokens", (tokens) => {
    if (tokens.access_token) {
      db.prepare(`
        UPDATE oauth_tokens
        SET access_token = ?, expires_at = ?
        WHERE user_id = ? AND provider = 'google'
      `).run(
        tokens.access_token,
        tokens.expiry_date ? new Date(tokens.expiry_date).toISOString() : null,
        userId,
      );
    }
  });

  const calendar = google.calendar({ version: "v3", auth: oauth2Client });
  const now = new Date();
  const max = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

  const resp = await calendar.events.list({
    calendarId: "primary",
    timeMin: now.toISOString(),
    timeMax: max.toISOString(),
    maxResults: 15,
    singleEvents: true,
    orderBy: "startTime",
  });

  const items = resp.data.items ?? [];

  return items.map((ev): CalendarEvent => {
    const isAllDay = Boolean(ev.start?.date && !ev.start?.dateTime);
    const startIso = ev.start?.dateTime ?? ev.start?.date ?? "";
    let startDisplay = "";
    try {
      const d = new Date(startIso);
      startDisplay = isAllDay
        ? d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
        : d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    } catch { startDisplay = startIso; }

    return {
      id: ev.id ?? startIso,
      summary: ev.summary ?? "(No title)",
      start: startDisplay,
      startIso,
      location: ev.location ?? undefined,
      allDay: isAllDay,
    };
  });
}
