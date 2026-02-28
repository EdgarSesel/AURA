import dotenv from "dotenv";
dotenv.config();

export const GROQ_API_KEY  = process.env.GROQ_API_KEY ?? "";
export const JWT_SECRET    = process.env.JWT_SECRET   ?? "aura-dev-secret-change-in-production";
export const FAST_MODEL    = "llama-3.1-8b-instant";
export const SMART_MODEL   = "llama-3.3-70b-versatile";
export const VISION_MODEL  = "llama-3.2-11b-vision-preview";
export const PORT          = Number(process.env.PORT) || 3000;

// Google Calendar OAuth (optional — calendar features disabled if not set)
export const GOOGLE_CLIENT_ID     = process.env.GOOGLE_CLIENT_ID     ?? "";
export const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET ?? "";
export const GOOGLE_REDIRECT_URI  = process.env.GOOGLE_REDIRECT_URI  ?? `http://localhost:${Number(process.env.PORT) || 3000}/api/calendar/callback`;
