import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { db } from "../db.js";
import { JWT_SECRET } from "../constants.js";
import { authenticate } from "../middleware/auth.js";
import { authLimiter } from "../middleware/rateLimit.js";

export const authRouter = Router();

authRouter.post("/register", authLimiter, async (req, res) => {
  const { username, email, password } = req.body;
  if (!username || !email || !password) {
    return res.status(400).json({ error: "Username, email, and password are required" });
  }
  if (typeof username !== "string" || username.trim().length < 2 || username.trim().length > 32) {
    return res.status(400).json({ error: "Username must be 2–32 characters" });
  }
  if (typeof password !== "string" || password.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters" });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Enter a valid email address" });
  }
  const existing = db.prepare("SELECT id FROM users WHERE email = ? OR username = ?").get(email.toLowerCase(), username.trim());
  if (existing) {
    return res.status(400).json({ error: "An account with that email or username already exists" });
  }
  const cleanUsername = username.trim();
  const cleanEmail    = email.toLowerCase().trim();
  const id = `u_${Date.now()}`;
  const passwordHash = await bcrypt.hash(password, 10);
  db.prepare("INSERT INTO users (id, username, email, password_hash) VALUES (?, ?, ?, ?)").run(id, cleanUsername, cleanEmail, passwordHash);
  const token = jwt.sign({ id, username: cleanUsername, email: cleanEmail }, JWT_SECRET, { expiresIn: "7d" });
  res.json({ token, user: { id, username: cleanUsername, email: cleanEmail } });
});

authRouter.post("/login", authLimiter, async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email.toLowerCase().trim()) as any;
  if (!user) return res.status(401).json({ error: "Invalid email or password" });
  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) return res.status(401).json({ error: "Invalid email or password" });
  const token = jwt.sign({ id: user.id, username: user.username, email: user.email }, JWT_SECRET, { expiresIn: "7d" });
  res.json({ token, user: { id: user.id, username: user.username, email: user.email } });
});

authRouter.get("/me", authenticate, (req: any, res) => {
  res.json({ user: req.user });
});
