import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { compterTables, lirePlan, relibeller, renommages, tablesDe, tablesRetirees, toutesTables, cleNom } from "@/lib/reservationsPlan";
import { compte, type StatutResa } from "@/lib/reservations";
import { getParisDate } from "@/lib/dateHelpers";
import { accesReservations, CLE_PLAN, lirePlanEtab } from "../acces";

export const runtime = "nodejs";

/**
 * Plans de salle du cahier de réservations (23/12/2026).
 * PUT { plan: { salles } } : remplace les plans de l'établissement. Réservé aux managers et à la direction.
 * Une table renommée garde ses réservations à venir (le libellé suit) ; une table retirée qui porte encore des
 * réservations à venir fait refuser l'enregistrement. La lecture se fait avec le cahier (GET /api/reservations).
 */
export async function PUT(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.manager) return NextResponse.json({ error: "Les plans de salle se modifient par un manager ou la direction." }, { status: 403 });
  const corps = (await req.json().catch(() => null)) as { plan?: unknown } | null;
  if (!corps?.plan || typeof corps.plan !== "object") return NextResponse.json({ error: "Plan illisible." }, { status: 400 });
  const plan = lirePlan(corps.plan);
  if (plan.salles.length === 0) return NextResponse.json({ error: "Il faut au moins une salle." }, { status: 400 });
  // Une table écartée en silence (nom en double ou vide) serait une table perdue : mieux vaut le dire
  if (toutesTables(plan).length !== compterTables(corps.plan)) return NextResponse.json({ error: "Deux tables portent le même nom, ou une table n'a pas de nom." }, { status: 400 });

  let avant;
  try { avant = (await lirePlanEtab(a.etabId)).plan; } catch { return NextResponse.json({ error: "Le plan en place n'a pas pu être lu. Réessayez." }, { status: 500 }); }
  const changes = renommages(avant, plan), retirees = new Set(tablesRetirees(avant, plan).map(cleNom));
  // Un nom retiré puis redonné à une autre table n'est pas une table perdue
  for (const t of toutesTables(plan)) retirees.delete(cleNom(t.nom));
  if (changes.size > 0 || retirees.size > 0) {
    const { data: avenir, error } = await supabaseAdmin.from("reservations").select("id, table_label, statut")
      .eq("etablissement_id", a.etabId).gte("jour", getParisDate()).not("table_label", "is", null).limit(5000);
    if (error) return NextResponse.json({ error: "Les réservations à venir n'ont pas pu être lues. Réessayez." }, { status: 500 });
    const portees = (avenir ?? []).filter((r) => compte({ statut: r.statut as StatutResa }));
    const bloquees = [...retirees].filter((n) => portees.some((r) => tablesDe(r.table_label).some((x) => cleNom(x) === n)));
    if (bloquees.length > 0) {
      return NextResponse.json({ error: `Des réservations à venir sont encore placées sur ${bloquees.length > 1 ? "les tables" : "la table"} ${bloquees.join(", ")}. Déplacez-les avant de ${bloquees.length > 1 ? "les" : "la"} retirer.` }, { status: 409 });
    }
    for (const r of avenir ?? []) {
      const label = relibeller(r.table_label, changes);
      if (label === null) continue;
      const { error: e } = await supabaseAdmin.from("reservations").update({ table_label: label }).eq("id", r.id).eq("etablissement_id", a.etabId);
      if (e) return NextResponse.json({ error: "Le renommage des tables n'a pas pu être reporté sur les réservations. Rien n'est enregistré, réessayez." }, { status: 500 });
    }
  }
  const { error } = await supabaseAdmin.from("etablissement_params").upsert(
    { etablissement_id: a.etabId, cle: CLE_PLAN, valeur: plan, updated_at: new Date().toISOString(), updated_by: a.userId },
    { onConflict: "etablissement_id,cle" },
  );
  if (error) return NextResponse.json({ error: "Le plan n'a pas pu être enregistré. Réessayez." }, { status: 500 });
  return NextResponse.json({ plan });
}
