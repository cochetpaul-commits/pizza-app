import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { PLAFOND, lireReglages } from "@/lib/reservations";
import { accesReservations, CLE_REGLAGES, lireCapacites, lireReglagesEtab } from "../acces";

export const runtime = "nodejs";

/**
 * Réglages du cahier de réservations (23/12/2026) : horaires, jours d'ouverture, créneaux, limites, fermetures.
 * GET : les réglages et les places. PUT { reglages, capacites } : réservé aux managers et à la direction.
 * Les places à l'abri (salle et pergolas ensemble) et au jardin restent celles d'Objectifs : une seule valeur pour
 * le cahier et le taux de remplissage. La part des pergolas, elle, est un réglage du cahier.
 */
export async function GET(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  try {
    const reglages = await lireReglagesEtab(a.etabId);
    const capacites = await lireCapacites(a.etabId, reglages);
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
  const corps = (await req.json().catch(() => null)) as { reglages?: unknown; capacites?: { salle?: unknown; pergolas?: unknown; jardin?: unknown } } | null;
  if (!corps?.reglages || typeof corps.reglages !== "object") return NextResponse.json({ error: "Réglages illisibles." }, { status: 400 });

  // Les places sont contrôlées avant toute écriture. Une place laissée vide n'est pas touchée (l'écran refuse de la vider).
  const lues: Record<"salle" | "pergolas" | "jardin", number | null> = { salle: null, pergolas: null, jardin: null };
  for (const zone of ["salle", "pergolas", "jardin"] as const) {
    const brut = corps.capacites?.[zone];
    if (brut === undefined || brut === null || brut === "") continue;
    const n = Number(brut);
    if (!Number.isInteger(n) || n < 1 || n > PLAFOND.places) return NextResponse.json({ error: `Le nombre de places doit être un entier entre 1 et ${PLAFOND.places}.` }, { status: 400 });
    lues[zone] = n;
  }
  // Ce que le corps ne dit pas garde sa valeur en base : une page restée ouverte sur une version d'avant les
  // exceptions ou les pergolas ne doit pas les effacer en enregistrant.
  let avant;
  try { avant = await lireReglagesEtab(a.etabId); } catch {
    return NextResponse.json({ error: "Les réglages du cahier n'ont pas pu être lus. Rien n'est enregistré." }, { status: 500 });
  }
  const pergolas = corps.capacites && "pergolas" in corps.capacites ? lues.pergolas : avant.placesPergolas;
  // Objectifs garde l'abri entier (salle et pergolas ensemble) : le taux de remplissage des analyses ne change pas
  const places: [string, number][] = [];
  if (lues.salle != null) {
    const abri = lues.salle + (pergolas ?? 0);
    if (abri > PLAFOND.places) return NextResponse.json({ error: `Salle et pergolas ensemble : ${PLAFOND.places} places au plus.` }, { status: 400 });
    places.push(["capacite_salle", abri]);
  }
  if (lues.jardin != null) places.push(["capacite_jardin", lues.jardin]);

  const { data: etab } = await supabaseAdmin.from("etablissements").select("jours_fermeture").eq("id", a.etabId).maybeSingle();
  const reglages = lireReglages({ exceptions: avant.exceptions, obligatoires: avant.obligatoires, jardinOuvert: avant.jardinOuvert, enLigne: avant.enLigne, durees: avant.durees, maxParReservation: avant.maxParReservation, retardMinutes: avant.retardMinutes, creneaux: avant.creneaux, ...corps.reglages, placesPergolas: pergolas }, (etab?.jours_fermeture as number[] | null) ?? []);
  // Les places d'abord : si elles échouent, rien n'est enregistré, et la part des pergolas ne se retrouve pas
  // appliquée à un ancien total.
  for (const [cle, n] of places) {
    const echec = await ecrireCapacite(a.etabId, cle, n);
    if (echec) return NextResponse.json({ error: "Les réglages n'ont pas pu être enregistrés. Réessayez." }, { status: 500 });
  }
  const { error } = await supabaseAdmin.from("etablissement_params").upsert(
    { etablissement_id: a.etabId, cle: CLE_REGLAGES, valeur: reglages, updated_at: new Date().toISOString(), updated_by: a.userId },
    { onConflict: "etablissement_id,cle" },
  );
  if (error) return NextResponse.json({ error: "Les places sont enregistrées, mais pas les horaires, les alertes ni les exceptions. Réessayez." }, { status: 500 });
  const capacites = await lireCapacites(a.etabId, reglages).catch(() => null);
  if (!capacites) return NextResponse.json({ error: "Réglages enregistrés, mais leur relecture a échoué. Rechargez la page." }, { status: 500 });
  return NextResponse.json({ reglages, capacites, modifiable: true });
}
