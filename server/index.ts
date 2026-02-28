import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";

// Initialize DB + embedder (must run before routes)
import "./db.js";

import { PORT } from "./constants.js";
import { errorHandler } from "./middleware/errorHandler.js";

import { authRouter }          from "./routes/auth.js";
import { memoryRouter }        from "./routes/memory.js";
import { sessionsRouter }      from "./routes/sessions.js";
import { conversationsRouter } from "./routes/conversations.js";
import { profileRouter }       from "./routes/profile.js";
import { briefingRouter }      from "./routes/briefing.js";
import { chatRouter }          from "./routes/chat.js";
import { notificationsRouter } from "./routes/notifications.js";
import { calendarRouter }      from "./routes/calendar.js";
import { analyticsRouter }     from "./routes/analytics.js";
import { emailRouter }         from "./routes/email.js";
import { habitsRouter }        from "./routes/habits.js";
import { syncRouter }          from "./routes/sync.js";
import { automationsRouter }   from "./routes/automations.js";
import { apiKeysRouter }       from "./routes/apikeys.js";
import { initScheduler }       from "./lib/scheduler.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  // ── API routes ──────────────────────────────────────────────────────────────
  app.use("/api/auth",          authRouter);
  app.use("/api/memory",        memoryRouter);
  app.use("/api/sessions",      sessionsRouter);
  app.use("/api/conversations", conversationsRouter);
  app.use("/api",               profileRouter);        // /api/profile, /api/settings, /api/quota, /api/reset
  app.use("/api",               briefingRouter);       // /api/briefing, /api/suggestions
  app.use("/api",               chatRouter);           // /api/chat
  app.use("/api/notifications", notificationsRouter);  // /api/notifications
  app.use("/api/calendar",      calendarRouter);        // /api/calendar
  app.use("/api/analytics",     analyticsRouter);       // /api/analytics
  app.use("/api/email",         emailRouter);           // /api/email
  app.use("/api",               habitsRouter);          // /api/habits
  app.use("/api",               syncRouter);            // /api/sync/*
  app.use("/api",               automationsRouter);     // /api/automations
  app.use("/api/admin",         apiKeysRouter);         // /api/admin/api-keys

  // ── Frontend serving ────────────────────────────────────────────────────────
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: "spa" });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, "..", "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => res.sendFile(path.join(distDir, "index.html")));
  }

  // ── Central error handler (must be last) ───────────────────────────────────
  app.use(errorHandler);

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`AURA Backend running on http://localhost:${PORT}`);
    initScheduler();
  });
}
