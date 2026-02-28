import webpush from "web-push";
import { db } from "../db.js";

// ── Auto-generate or load VAPID keys ─────────────────────────────────────────
// Keys auto-generated on first run and persisted in server_config.
// Override by setting VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY in .env.

function getOrCreateVapidKeys(): { publicKey: string; privateKey: string } {
  const envPublic  = process.env.VAPID_PUBLIC_KEY  ?? "";
  const envPrivate = process.env.VAPID_PRIVATE_KEY ?? "";
  if (envPublic && envPrivate) return { publicKey: envPublic, privateKey: envPrivate };

  const pubRow  = db.prepare("SELECT value FROM server_config WHERE key = 'vapid_public_key'").get()  as any;
  const privRow = db.prepare("SELECT value FROM server_config WHERE key = 'vapid_private_key'").get() as any;
  if (pubRow?.value && privRow?.value) return { publicKey: pubRow.value, privateKey: privRow.value };

  const keys = webpush.generateVAPIDKeys();
  db.prepare("INSERT OR REPLACE INTO server_config (key, value) VALUES ('vapid_public_key',  ?)").run(keys.publicKey);
  db.prepare("INSERT OR REPLACE INTO server_config (key, value) VALUES ('vapid_private_key', ?)").run(keys.privateKey);
  console.log("[AURA] VAPID keys auto-generated and stored in DB.");
  return keys;
}

const vapidKeys    = getOrCreateVapidKeys();
const vapidSubject = process.env.VAPID_SUBJECT || "mailto:aura@localhost";
webpush.setVapidDetails(vapidSubject, vapidKeys.publicKey, vapidKeys.privateKey);

export const VAPID_PUBLIC_KEY = vapidKeys.publicKey;

// ── Send to all subscriptions for a user ────────────────────────────────────

export async function sendPushNotification(
  userId: string,
  payload: { title: string; body: string; link?: string }
): Promise<void> {
  const subs = db.prepare(
    "SELECT endpoint, keys_p256dh, keys_auth FROM push_subscriptions WHERE user_id = ?"
  ).all(userId) as any[];

  if (subs.length === 0) return;

  await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.keys_p256dh, auth: sub.keys_auth } },
          JSON.stringify(payload),
          { TTL: 86400 }
        );
      } catch (err: any) {
        // 410 Gone / 404 = subscription expired — clean it up
        if (err.statusCode === 410 || err.statusCode === 404) {
          db.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?")
            .run(userId, sub.endpoint);
        }
      }
    })
  );
}

// ── Convenience: insert in-app notification + push ───────────────────────────

export async function notifyUser(
  userId: string,
  opts: { id?: string; type: string; title: string; body: string; link?: string }
): Promise<void> {
  const notifId = opts.id ?? `n_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  db.prepare(
    "INSERT OR IGNORE INTO notifications (id, user_id, type, title, body, link) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(notifId, userId, opts.type, opts.title, opts.body, opts.link ?? null);

  await sendPushNotification(userId, {
    title: opts.title,
    body: opts.body,
    link: opts.link,
  });
}
