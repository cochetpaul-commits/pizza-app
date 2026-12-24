import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { ZONES, estJour, sansPrevisionsPassees, type Reservation, type ZoneResa } from "@/lib/reservations";
import { controlerMouvements, type Controle, type DemandeTables, type Mouvement } from "@/lib/reservationsDeplacement";
import { BORNES } from "@/lib/reservationsPlan";
import { maintenantParis } from "@/lib/reservationsPublic";
import { accesReservations, lirePlanEtab, lireReglagesAvecMeteo } from "../acces";
import { UUID, relirePourCahier } from "../lignes";
import { seulSurLeJour } from "../placement";

export const runtime = "nodejs";

/**
 * Changer des réservations de table (24/12/2026) : glisser sur le plan, ou « Changer de table » dans le pop-up. Même
 * autorisation que modifier une réservation (« Cahier de réservations »).
 * POST { action, jour, mouvements: [{ id, attendu: { table_label, heure, couverts }, table_label, zone?, avec? }], forcer? }
 *   « deplacer » : une réservation ; « interchanger » : deux, chacune vers les tables de l'autre ; « remettre » : le
 *   « Annuler » de l'écran, une ou deux réservations rendues à leurs tables et à leur zone d'avant (`avec` : celles qui partageaient déjà leurs tables avant le geste).
 * `attendu` : la réservation telle que l'écran la montrait. Si elle n'est plus ainsi, 409 et rien n'est écrit ; l'écriture
 *   elle-même ne passe que si la ligne porte encore cet état. Tout se fait sous le bail de la journée (seulSurLeJour).
 * Seules la table et la zone s'écrivent (la zone suit la table) : ni l'heure, ni l'état, ni l'horaire proposé, ni le jeton, ni
 *   le journal ne changent, et AUCUN e-mail ne part. Une table prise n'est jamais forcée ; `forcer` ne vaut que pour trop petite, bloquée ou fermée.
 * Réponse : `reservations`, les lignes à jour comme le cahier les lit. Refus : 409 avec `error`.
 */
const refus = (error: string, status: number) => NextResponse.json({ error }, { status });
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const estLabel = (v: unknown): v is string | null => v === null || (typeof v === "string" && v.length <= BORNES.label);
function lireDemande(brut: unknown): DemandeTables | null {
  const b = (brut && typeof brut === "object" ? brut : {}) as Record<string, unknown>;
  if (b.action !== "deplacer" && b.action !== "interchanger" && b.action !== "remettre") return null;
  if (typeof b.jour !== "string" || !estJour(b.jour) || !Array.isArray(b.mouvements)) return null;
  const mouvements: Mouvement[] = [];
  for (const x of b.mouvements.slice(0, 3)) {
    const m = (x ?? {}) as Record<string, unknown>, a = (m.attendu ?? {}) as Record<string, unknown>;
    if (typeof m.id !== "string" || !UUID.test(m.id) || !estLabel(m.table_label) || !estLabel(a.table_label) || typeof a.heure !== "string" || !HEURE.test(a.heure) || !Number.isInteger(a.couverts)) return null;
    if (m.zone != null && !ZONES.includes(m.zone as ZoneResa)) return null;
    if (m.avec != null && (!Array.isArray(m.avec) || m.avec.length > 50 || !m.avec.every((x) => typeof x === "string" && UUID.test(x)))) return null;
    mouvements.push({ id: m.id, attendu: { table_label: a.table_label, heure: a.heure, couverts: a.couverts as number }, table_label: m.table_label, zone: (m.zone as ZoneResa | null | undefined) ?? null, avec: (m.avec as string[] | undefined) ?? [] });
  }
  const attendus = b.action === "deplacer" ? [1] : b.action === "interchanger" ? [2] : [1, 2];
  if (!attendus.includes(mouvements.length) || new Set(mouvements.map((m) => m.id)).size !== mouvements.length) return null;
  return { action: b.action, jour: b.jour, mouvements, forcer: b.forcer === true };
}

type Place = Pick<Reservation, "table_label" | "zone">;
/** Écrit la table et la zone, seulement si la ligne porte encore l'état lu : « perdue » si quelqu'un l'a touchée entre-temps */
async function ecrire(etabId: string, userId: string, lue: Reservation, de: string | null, vers: Place): Promise<"ok" | "perdue" | "erreur"> {
  const q = supabaseAdmin.from("reservations").update({ table_label: vers.table_label, zone: vers.zone, updated_by: userId, updated_at: new Date().toISOString() })
    .eq("id", lue.id).eq("etablissement_id", etabId).eq("jour", lue.jour).eq("heure", lue.heure).eq("couverts", lue.couverts);
  const { data, error } = await (de === null ? q.is("table_label", null) : q.eq("table_label", de)).select("id");
  if (error) { console.error("[reservations] changement de table :", error.message); return "erreur"; }
  return (data ?? []).length > 0 ? "ok" : "perdue";
}

const CHANGE = "Cette réservation vient d'être modifiée sur un autre poste. Rien n'est changé : vérifiez le cahier, puis recommencez.";

export async function POST(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  const d = lireDemande(await req.json().catch(() => null));
  if (!d) return refus("Déplacement illisible. Rechargez le cahier, puis recommencez.", 400);
  let issue: { reponse: NextResponse } | { ids: string[] };
  try {
    issue = await seulSurLeJour(a.etabId, d.jour, async () => {
      const [{ plan }, lus, { data, error }] = await Promise.all([
        lirePlanEtab(a.etabId), lireReglagesAvecMeteo(a.etabId, d.jour, d.jour),
        supabaseAdmin.from("reservations").select("id, jour, heure, service, couverts, nom, prenom, zone, table_label, statut").eq("etablissement_id", a.etabId).eq("jour", d.jour).limit(2000),
      ]);
      if (error) throw new Error(error.message);
      const brutes = (data ?? []) as unknown as Reservation[], liste = brutes.map((r) => ({ ...r, heure: String(r.heure).slice(0, 5) }));
      // Avec la météo, comme à l'écran : le jardin peut être fermé pour la pluie annoncée
      const maintenant = maintenantParis(new Date()), reglages = { ...lus, previsions: sansPrevisionsPassees(lus.previsions, maintenant.jour) };
      const c: Controle = controlerMouvements(d, plan, liste, reglages, maintenant);
      if ("refus" in c) return { reponse: refus(c.refus, 409) };
      const faits: { lue: Reservation; vers: Place }[] = [];
      for (const vers of c.ecrire) {
        const lue = brutes.find((r) => r.id === vers.id)!;
        const r = await ecrire(a.etabId, a.userId, lue, lue.table_label, vers);
        if (r === "ok") { faits.push({ lue, vers }); continue; }
        // Une panne ne dit pas si l'écriture est passée : on la défait elle aussi (sans effet si rien n'avait changé)
        let incertaine = false;
        if (r === "erreur") {
          const defaire = () => ecrire(a.etabId, a.userId, lue, vers.table_label, lue);
          incertaine = (await defaire()) === "erreur" && (await defaire()) === "erreur";
        }
        // La seconde écriture ne passe pas : la première retrouve sa table et sa zone, personne ne reste à moitié déplacé
        for (const f of faits) {
          const remise = await ecrire(a.etabId, a.userId, f.lue, f.vers.table_label, f.lue);
          if (remise !== "ok" && (remise === "perdue" || (await ecrire(a.etabId, a.userId, f.lue, f.vers.table_label, f.lue)) !== "ok")) {
            return { reponse: refus("L'échange s'est arrêté à moitié : une seule des deux réservations a changé de table. Vérifiez leurs tables dans le cahier.", 500) };
          }
        }
        return { reponse: r === "perdue" ? refus(CHANGE, 409) : incertaine ? refus("Le changement n'a pas pu être vérifié : regardez les tables dans le cahier.", 500) : refus("Le changement de table n'a pas pu être enregistré. Rien n'est changé : réessayez.", 500) };
      }
      return { ids: faits.map((f) => f.lue.id) };
    });
  } catch (e) {
    console.error("[reservations] changement de table :", e);
    return refus("Le cahier n'a pas pu être lu. Rien n'est changé : réessayez.", 500);
  }
  if ("reponse" in issue) return issue.reponse;
  // Relues hors du bail : le changement est fait, l'autre poste n'attend pas
  const reservations = (await Promise.all(issue.ids.map((id) => relirePourCahier(a.etabId, id, a.manager).catch(() => null)))).filter(Boolean);
  return NextResponse.json({ reservations });
}
