import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { cleNom, compterTables, lirePlan, nomsPerdus, relibeller, renommages, rezoner, suivreTables, tablesDe, toutesTables, verifierGroupes, zonesChangees } from "@/lib/reservationsPlan";
import { compte, type StatutResa } from "@/lib/reservations";
import { getParisDate } from "@/lib/dateHelpers";
import { accesReservations, CLE_PLAN, lirePlanEtab } from "../acces";

export const runtime = "nodejs";

type Ligne = { id: string; table_label: string | null; zone: string | null; statut: string };
const PAGE = 1000;

/**
 * Plans de salle du cahier de réservations (23/12/2026).
 * PUT { plan: { salles, groupes, ordre }, version } : remplace les plans de l'établissement. Réservé aux managers et à la direction.
 * Les groupes de tables et l'ordre d'attribution sont vérifiés (bornes, tables existantes et de la même salle, doublons) ;
 * un envoi qui n'en parle pas (page restée ouverte depuis avant eux) garde ceux en place, renommages suivis.
 * `version` est celle reçue avec le cahier : si un autre poste a enregistré entre-temps, l'enregistrement est refusé.
 * Une table renommée garde ses réservations à venir (le libellé suit, la zone aussi si sa salle change de zone) ;
 * une table retirée qui porte encore des réservations à venir fait refuser l'enregistrement.
 * Le report sur les réservations n'est pas une transaction : s'il échoue en route, ce qui a été écrit est remis
 * comme avant, et le plan n'est pas enregistré.
 */
export async function PUT(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.manager) return NextResponse.json({ error: "Les plans de salle se modifient par un manager ou la direction." }, { status: 403 });
  const corps = (await req.json().catch(() => null)) as { plan?: unknown; version?: unknown } | null;
  if (!corps?.plan || typeof corps.plan !== "object") return NextResponse.json({ error: "Plan illisible." }, { status: 400 });
  let plan = lirePlan(corps.plan);
  if (plan.salles.length === 0) return NextResponse.json({ error: "Il faut au moins une salle." }, { status: 400 });
  // Une table écartée en silence (nom en double ou vide) serait une table perdue : mieux vaut le dire
  if (toutesTables(plan).length !== compterTables(corps.plan)) return NextResponse.json({ error: "Une table n'a pas pu être lue : nom en double, nom vide ou limite dépassée." }, { status: 400 });
  const sansGroupes = (corps.plan as { groupes?: unknown }).groupes === undefined;
  const refus = sansGroupes ? null : verifierGroupes(corps.plan, plan);
  if (refus) return NextResponse.json({ error: refus }, { status: 400 });

  let enPlace;
  try { enPlace = await lirePlanEtab(a.etabId); } catch { return NextResponse.json({ error: "Le plan en place n'a pas pu être lu. Réessayez." }, { status: 500 }); }
  if ((corps.version ?? null) !== enPlace.version) {
    return NextResponse.json({ error: "Les plans ont été modifiés sur un autre poste depuis l'ouverture de l'atelier. Fermez-le et rouvrez-le pour repartir des plans à jour." }, { status: 409 });
  }
  const avant = enPlace.plan;
  if (sansGroupes) plan = suivreTables(avant, plan.salles);
  const noms = renommages(avant, plan), zones = zonesChangees(avant, plan), perdus = nomsPerdus(avant, plan).map(cleNom);
  const faits: Ligne[] = [];
  if (noms.size > 0 || zones.size > 0 || perdus.length > 0) {
    const avenir: Ligne[] = [];
    for (let de = 0; ; de += PAGE) {
      const { data, error } = await supabaseAdmin.from("reservations").select("id, table_label, zone, statut")
        .eq("etablissement_id", a.etabId).gte("jour", getParisDate()).not("table_label", "is", null).order("id").range(de, de + PAGE - 1);
      if (error) return NextResponse.json({ error: "Les réservations à venir n'ont pas pu être lues. Réessayez." }, { status: 500 });
      avenir.push(...((data ?? []) as Ligne[]));
      if ((data ?? []).length < PAGE) break;
    }
    const portees = avenir.filter((r) => compte({ statut: r.statut as StatutResa }));
    const bloquees = perdus.filter((n) => portees.some((r) => tablesDe(r.table_label).some((x) => cleNom(x) === n)));
    if (bloquees.length > 0) {
      return NextResponse.json({ error: `Des réservations à venir sont encore placées sur ${bloquees.length > 1 ? "les tables" : "la table"} ${bloquees.join(", ")}. Déplacez-les avant de ${bloquees.length > 1 ? "les" : "la"} retirer ou de donner ${bloquees.length > 1 ? "leurs noms" : "son nom"} à une autre.` }, { status: 409 });
    }
    const defaire = async () => { for (const r of faits) await supabaseAdmin.from("reservations").update({ table_label: r.table_label, zone: r.zone, updated_by: a.userId }).eq("id", r.id).eq("etablissement_id", a.etabId); };
    for (const r of avenir) {
      // La zone se juge sur le libellé d'avant ; chaque réservation est réécrite une seule fois, depuis son libellé d'origine
      const label = relibeller(r.table_label, noms), zone = rezoner(r.table_label, r.zone, zones);
      if (label === null && zone === null) continue;
      const { error } = await supabaseAdmin.from("reservations").update({ ...(label !== null ? { table_label: label } : {}), ...(zone !== null ? { zone } : {}), updated_by: a.userId }).eq("id", r.id).eq("etablissement_id", a.etabId);
      if (error) {
        await defaire();
        return NextResponse.json({ error: "Le changement n'a pas pu être reporté sur les réservations. Rien n'est enregistré, réessayez." }, { status: 500 });
      }
      faits.push(r);
    }
  }
  const { data: ecrit, error } = await supabaseAdmin.from("etablissement_params").upsert(
    { etablissement_id: a.etabId, cle: CLE_PLAN, valeur: plan, updated_at: new Date().toISOString(), updated_by: a.userId },
    { onConflict: "etablissement_id,cle" },
  ).select("updated_at").maybeSingle();
  if (error) {
    for (const r of faits) await supabaseAdmin.from("reservations").update({ table_label: r.table_label, zone: r.zone, updated_by: a.userId }).eq("id", r.id).eq("etablissement_id", a.etabId);
    return NextResponse.json({ error: "Le plan n'a pas pu être enregistré. Réessayez." }, { status: 500 });
  }
  return NextResponse.json({ plan, version: (ecrit?.updated_at as string | undefined) ?? null });
}
