import rateLimit from "express-rate-limit";

const msg = (text: string) => ({ error: text });

/** AI endpoints — chat, briefing, suggestions */
export const aiLimiter = rateLimit({
  windowMs: 60_000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: msg("Too many AI requests — please wait a moment."),
});

/** File upload */
export const uploadLimiter = rateLimit({
  windowMs: 60_000,
  max: 10,
  message: msg("Too many uploads — please wait a moment."),
});

/** General CRUD endpoints */
export const crudLimiter = rateLimit({
  windowMs: 60_000,
  max: 200,
  message: msg("Too many requests."),
});

/** Auth endpoints — prevents brute force */
export const authLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: 15,
  message: msg("Too many auth attempts — try again later."),
});
