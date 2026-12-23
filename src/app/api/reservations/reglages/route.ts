import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { PLAFOND, lireReglages } from "@/lib/reservations";
import { accesReservations, CLE_REGLAGES, lireCapacites, lireReglagesEtab } from "../acces";

export const runtime = "nodejs";

/**
 * Réglages du cahier de réservations (23/12/2026) : horaires, jours d'ouverture, créneaux, limites, fermetures.
 * GET : les réglages et les places. PUT { reglages, capacites } : réservé aux managers et à la direction.
 * Les places (salle, jardin) restent celles d'Objectifs : une seule valeur pour le cahier et le taux de remplissage.
 */
export async function GET(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  try {
    const [reglages, capacites] = await Promise.all([lireReglagesEtab(a.etabId), lireCapacites(a.etabId)]);
    return NextResponse.json({ reglages, capacites, modifiable: a.manager });
  } catch {
    return NextResponse.json({ error: "Les réglages du cahier n'ont pas pu être lus. Réessayez." }, { status: 500 });
  }
}

async function ecrireCapacite(etabId: string, cle: string, valeur: number): Promise<string | null> {
  const { data: lignes, error } = await supabaseAdmin.from("objectifs").update({ valeur, updated_at: new Date().toISOString() })
    .eq("etablissement_id", etabId).eq("cle", cle).is("periode_debut", null).select("id");
  if (error) return error.message;
  if ((lignes ?? []).length > 0) return null;
  const { error: e2 } = await supabaseAdmin.from("objectifs").insert({ etablissement_id: etabId, cle, valeur, unite: "couverts" });
  return e2?.message ?? null;
}

export async function PUT(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.manager) return NextResponse.json({ error: "Les réglages du cahier sont réservés aux managers et à la direction." }, { status: 403 });
  const corps = (await req.json().catch(() => null)) as { reglages?: unknown; capacites?: { salle?: unknown; jardin?: unknown } } | null;
  if (!corps?.reglages || typeof corps.reglages !== "object") return NextResponse.json({ error: "Réglages illisibles." }, { status: 400 });

  // Les places sont contrôlées avant toute écriture. Une place laissée vide n'est pas touchée (l'écran refuse de la vider).
  const places: [string, number][] = [];
  for (const [cle, brut] of [["capacite_salle", corps.capacites?.salle], ["capacite_jardin", corps.capacites?.jardin]] as const) {
    if (brut === undefined || brut === null || brut === "") continue;
    const n = Number(brut);
    if (!Number.isInteger(n) || n < 1 || n > PLAFOND.places) return NextResponse.json({ error: `Le nombre de places doit être un entier entre 1 et ${PLAFOND.places}.` }, { status: 400 });
    places.push([cle, n]);
  }

  const { data: etab } = await supabaseAdmin.from("etablissements").select("jours_fermeture").eq("id", a.etabId).maybeSingle();
  const reglages = lireReglages(corps.reglages, (etab?.jours_fermeture as number[] | null) ?? []);
  const { error } = await supabaseAdmin.from("etablissement_params").upsert(
    { etablissement_id: a.etabId, cle: CLE_REGLAGES, valeur: reglages, updated_at: new Date().toISOString(), updated_by: a.userId },
    { onConflict: "etablissement_id,cle" },
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  for (const [cle, n] of places) {
    const echec = await ecrireCapacite(a.etabId, cle, n);
    if (echec) return NextResponse.json({ error: "Les horaires et les alertes sont enregistrés, mais pas les places. Réessayez." }, { status: 500 });
  }
  const capacites = await lireCapacites(a.etabId).catch(() => null);
  if (!capacites) return NextResponse.json({ error: "Réglages enregistrés, mais leur relecture a échoué. Rechargez la page." }, { status: 500 });
  return NextResponse.json({ reglages, capacites, modifiable: true });
}
