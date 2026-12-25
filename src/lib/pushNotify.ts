import webpush from "web-push";
import { supabaseAdmin } from "./supabaseAdmin";

type PushPayload = { title: string; body: string; url?: string; badgeCount?: number };

let vapidReady = false;
function ensureVapid() {
  if (vapidReady) return;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return;
  webpush.setVapidDetails("mailto:contact@ifratelli.fr", pub, priv);
  vapidReady = true;
}

/**
 * Count pending items that deserve a badge (commandes en attente).
 */
async function getPendingBadgeCount(): Promise<number> {
  const { count } = await supabaseAdmin
    .from("commande_sessions")
    .select("id", { count: "exact", head: true })
    .eq("status", "en_attente");
  return count ?? 0;
}

/**
 * Send push notifications to all group_admin users.
 * Automatically cleans up expired/invalid subscriptions.
 * Adds badgeCount (pending commandes) if not provided.
 */
export async function notifyGroupAdmins(payload: PushPayload): Promise<void> {
  try {
    ensureVapid();
  } catch (e) {
    // Clé VAPID invalide (ex. « = » de padding) : on journalise, on n'échoue pas
    console.error("[push] configuration VAPID invalide :", e instanceof Error ? e.message : e);
    return;
  }
  if (!vapidReady) return;
  const { data: admins } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("role", "group_admin");

  if (!admins?.length) return;
  const adminIds = admins.map((a: { id: string }) => a.id);

  const { data: subs } = await supabaseAdmin
    .from("push_subscriptions")
    .select("*")
    .in("user_id", adminIds);

  if (!subs?.length) return;

  // Auto-compute badge count if not provided
  if (payload.badgeCount == null) {
    payload.badgeCount = await getPendingBadgeCount();
  }
  const jsonPayload = JSON.stringify(payload);
  const expired: string[] = [];

  await Promise.allSettled(
    subs.map(async (sub: { id: string; endpoint: string; keys_p256dh: string; keys_auth: string }) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.keys_p256dh, auth: sub.keys_auth } },
          jsonPayload,
        );
      } catch (err: unknown) {
        if ((err as { statusCode?: number }).statusCode === 410) {
          expired.push(sub.id);
        }
      }
    }),
  );

  if (expired.length > 0) {
    await supabaseAdmin.from("push_subscriptions").delete().in("id", expired);
  }
}

/**
 * Notification push à des comptes précis (planning publié, 18/12/2026). Silencieux si les clés VAPID
 * manquent ou si personne n'est abonné ; nettoie les abonnements expirés.
 */
export async function notifyUsers(userIds: string[], payload: PushPayload, garder?: (userId: string, endpoint: string) => boolean): Promise<void> {
  if (userIds.length === 0) return;
  try {
    ensureVapid();
  } catch (e) {
    console.error("[push] configuration VAPID invalide :", e instanceof Error ? e.message : e);
    return;
  }
  if (!vapidReady) return;
  const { data: lus } = await supabaseAdmin.from("push_subscriptions").select("*").in("user_id", userIds);
  // `garder` : seulement certains appareils (appels du restaurant, demandés appareil par appareil)
  const subs = garder ? (lus ?? []).filter((s: { user_id: string; endpoint: string }) => garder(s.user_id, s.endpoint)) : lus;
  if (!subs?.length) return;
  const jsonPayload = JSON.stringify(payload);
  const expired: string[] = [];
  await Promise.allSettled(
    subs.map(async (sub: { id: string; endpoint: string; keys_p256dh: string; keys_auth: string }) => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.keys_p256dh, auth: sub.keys_auth } }, jsonPayload);
      } catch (err: unknown) {
        // 404 et 410 : abonnement disparu. 403 : abonnement créé avec une ancienne clé serveur, il ne marchera plus.
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 410 || code === 404 || code === 403) expired.push(sub.id);
        else console.error("[push] envoi refusé :", code ?? (err instanceof Error ? err.message : err));
      }
    }),
  );
  if (expired.length > 0) await supabaseAdmin.from("push_subscriptions").delete().in("id", expired);
}
