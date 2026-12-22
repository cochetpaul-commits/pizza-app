import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * Le compte connecté, sans exiger d'établissement (23/12/2026) : un équipier sans établissement
 * dans son profil était refusé, et son abonnement n'était jamais enregistré.
 */
async function compte(req: NextRequest): Promise<string | null> {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data: auth } = await supabaseAdmin.auth.getUser(token);
  if (!auth?.user) return null;
  const { data: profil } = await supabaseAdmin.from("profiles").select("desactive_le").eq("id", auth.user.id).maybeSingle();
  return profil?.desactive_le ? null : auth.user.id;
}

/**
 * POST /api/push/subscribe
 * Register a push subscription for the authenticated user.
 * Body: { endpoint, keys: { p256dh, auth } }
 */
export async function POST(req: NextRequest) {
  const userId = await compte(req);
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const { endpoint, keys } = await req.json();
  if (!endpoint || !keys?.p256dh || !keys?.auth) {
    return NextResponse.json({ error: "endpoint et keys requis" }, { status: 400 });
  }

  const { error } = await supabaseAdmin
    .from("push_subscriptions")
    .upsert(
      {
        user_id: userId,
        endpoint,
        keys_p256dh: keys.p256dh,
        keys_auth: keys.auth,
      },
      { onConflict: "user_id,endpoint" },
    );

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/**
 * DELETE /api/push/subscribe
 * Unregister a push subscription.
 * Body: { endpoint }
 */
export async function DELETE(req: NextRequest) {
  const userId = await compte(req);
  if (!userId) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const { endpoint } = await req.json();
  if (!endpoint) {
    return NextResponse.json({ error: "endpoint requis" }, { status: 400 });
  }

  await supabaseAdmin
    .from("push_subscriptions")
    .delete()
    .eq("user_id", userId)
    .eq("endpoint", endpoint);

  return NextResponse.json({ ok: true });
}
