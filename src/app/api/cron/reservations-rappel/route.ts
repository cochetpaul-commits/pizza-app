import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { cronUnauthorized } from "@/lib/cronAuth";
import { decalerJour, fermetureDu, serviceDe, type Fermeture } from "@/lib/reservations";
import { doitRappeler, lienSuivi, maintenantParis, prenomPourCourriel, texteRappel } from "@/lib/reservationsPublic";
import { lireReglagesEtab } from "../../reservations/acces";
import { menageAppels } from "../../reservations/telephone";
import { purger } from "../../reservations/conservation";
import { jourLimite } from "@/lib/reservationsDonnees";
import { envoyerSuites } from "./suites";
import { absentEnBase, envoyerSuivi, jetonDe, origineSuivi, rappelParti } from "../../reservations/courriel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;
/** Le temps que la tâche se donne avant de s'arrêter d'elle-même, pour rendre son compte rendu (80 % du temps permis) */
const BUDGET_MS = maxDuration * 800;

/**
 * Rappel de la veille (24/12/2026), puis messages d'après la visite (suites.ts, 25/12/2026), une fois par jour en fin de matinée (cron Vercel, 09:00 UTC). Pour chaque
 * établissement dont le réglage « rappel » est actif, les réservations confirmées du lendemain (à Paris) qui ont une
 * adresse reçoivent un e-mail avec le lien de suivi, puis passent « à reconfirmer » : le client confirme ou annule
 * d'un appui. Un seul rappel par réservation : l'envoi se réserve au journal (index unique), et sans journal rien ne part.
 * Sans adresse publique de l'appli, le lien ne peut pas être fabriqué : aucun rappel ne part, et le compte rendu le dit.
 * Une réservation sous option n'a pas de rappel et garde son état : rien n'est confirmé au client avant l'équipe.
 * Une réservation prise depuis moins de douze heures vient de recevoir sa confirmation : elle n'a pas de rappel.
 * Une réservation dont le service est couvert par une fermeture exceptionnelle n'a pas de rappel non plus : le compte rendu le dit.
 * Les envois se font un par un : si le temps manque, la tâche s'arrête avant d'être coupée et compte ce qui reste
 * (`restants`) ; relancée, elle reprend sans doublon. Un rappel parti dont l'état n'a pas pu être changé est réparé au
 * passage suivant. Le compte rendu ne porte que des nombres : ni nom, ni adresse.
 */
type Ligne = { id: string; prenom: string | null; email: string | null; origine: string | null; statut: string; jour: string; heure: string; couverts: number; created_at: string | null; option_jusqu_au?: string | null };

const A_LIRE = "id, prenom, email, origine, statut, jour, heure, couverts, created_at";

/** Passe la réservation « à reconfirmer », seulement si elle est encore « confirmée » : un geste de l'équipe entre-temps n'est pas écrasé. Un second essai si la base ne répond pas. */
async function demanderReconfirmation(id: string): Promise<boolean> {
  for (let essai = 0; essai < 2; essai++) {
    const { error } = await supabaseAdmin.from("reservations").update({ statut: "a_reconfirmer", updated_by: null, updated_at: new Date().toISOString() }).eq("id", id).eq("statut", "confirmee");
    if (!error) return true;
  }
  return false;
}

export async function GET(req: NextRequest) {
  const refus = cronUnauthorized(req);
  if (refus) return refus;
  const depart = Date.now();
  const maintenant = maintenantParis(new Date(depart));
  const demain = decalerJour(maintenant.jour, 1);
  // En premier : les numéros s'effacent à la date dite, même si la suite s'arrête en route
  await menageAppels(new Date(depart));
  const origine = origineSuivi();
  const compte = { jour: demain, etablissements: 0, envoyes: 0, ignores: 0, echecs: 0, restants: 0, motif: null as string | null, suites: { envoyes: 0, ignores: 0, echecs: 0, restants: 0 }, effaces: { reservations: 0, fiches: 0, echecs: 0 } };
  // Dit en dernier, si rien d'autre n'est à dire : une fermeture ne cache pas une panne
  let surFermeture = false;
  const ETAT_NON_CHANGE = "Un rappel au moins est parti sans que l'état de la réservation ait pu être changé.";

  const { data: etabs, error } = await supabaseAdmin.from("etablissements").select("id, nom").eq("actif", true);
  if (error) return NextResponse.json({ ...compte, motif: "Les établissements n'ont pas pu être lus." }, { status: 500 });

  for (const etab of etabs ?? []) {
    const etabId = etab.id as string, etabNom = String(etab.nom ?? "");
    let rappelActif: boolean, telephone: string, fermetures: Fermeture[];
    try { const reglages = await lireReglagesEtab(etabId); rappelActif = reglages.enLigne.rappel === true; telephone = reglages.telephoneRestaurant; fermetures = reglages.fermetures; } catch { compte.echecs++; continue; }
    if (!rappelActif) continue;
    compte.etablissements++;
    if (!origine) { compte.motif = "L'adresse publique de l'application n'est pas réglée : le lien de suivi ne peut pas être fabriqué, aucun rappel n'est parti."; continue; }

    const lire = (colonnes: string) => supabaseAdmin.from("reservations").select(colonnes).eq("etablissement_id", etabId).eq("jour", demain).eq("statut", "confirmee").order("heure").limit(1000);
    let { data, error: e2 } = await lire(`${A_LIRE}, option_jusqu_au`);
    // Colonne de l'option pas encore en base (migration « reservations_etiquettes_couleur_option ») : personne n'est sous option
    if (e2 && absentEnBase(e2)) ({ data, error: e2 } = await lire(A_LIRE));
    if (e2) { compte.echecs++; continue; }
    const lignes = (data ?? []) as unknown as Ligne[];
    for (const [i, r] of lignes.entries()) {
      // Le temps manque : on s'arrête ici plutôt que d'être coupé en plein envoi, et le compte rendu le dit
      if (Date.now() - depart > BUDGET_MS) {
        compte.restants += lignes.length - i;
        compte.motif = "Le temps a manqué : des réservations n'ont pas été traitées. Relancez la tâche, elle reprend sans doublon.";
        break;
      }
      const ferme = fermetureDu(r.jour, serviceDe(String(r.heure).slice(0, 5)), { fermetures }) !== null;
      if (ferme) surFermeture = true;
      if (!doitRappeler({ rappelActif, email: r.email, origine: r.origine, statut: r.statut, jour: r.jour, maintenant, creeLe: r.created_at, instant: depart, option: r.option_jusqu_au, ferme })) { compte.ignores++; continue; }
      // Sans lien, le rappel n'aurait pas de bouton : il ne part pas
      const lien = lienSuivi(origine, await jetonDe(r.id));
      if (!lien) { compte.echecs++; compte.motif ??= "Le lien de suivi n'a pas pu être fabriqué pour une réservation au moins (migration « reservations_suivi » à appliquer ?)."; continue; }
      const issue = await envoyerSuivi({
        type: "rappel", journalExige: true, suivi: { reservationId: r.id, etabId }, etabNom, email: (r.email as string).trim(),
        courriel: texteRappel({ etabNom, prenom: prenomPourCourriel(r.prenom), jour: r.jour, heure: String(r.heure).slice(0, 5), couverts: r.couverts, lien, telephone }),
      });
      if (issue === "aucun") {
        // Le rappel est déjà parti à un passage précédent et la réservation est restée « confirmée » (état non écrit,
        // tâche coupée) : l'état se répare ici, pour que le lien propose bien la reconfirmation
        if ((await rappelParti(r.id)) && !(await demanderReconfirmation(r.id))) compte.motif ??= ETAT_NON_CHANGE;
        compte.ignores++; continue;
      }
      if (issue === "non_envoye") { compte.echecs++; continue; }
      compte.envoyes++;
      if (!(await demanderReconfirmation(r.id))) compte.motif ??= ETAT_NON_CHANGE;
    }
  }
  // Après tous les rappels, qui ont une heure à tenir : les messages d'après la visite, avec le temps qui reste
  for (const etab of etabs ?? []) {
    const suites = await lireReglagesEtab(etab.id as string).then((r) => r.suites, () => null);
    if (!suites) { compte.suites.echecs++; continue; }
    const fait = await envoyerSuites({ etabId: etab.id as string, etabNom: String(etab.nom ?? ""), suites, aujourdhui: maintenant.jour, tempsEpuise: () => Date.now() - depart > BUDGET_MS });
    for (const k of ["envoyes", "ignores", "echecs", "restants"] as const) compte.suites[k] += fait[k];
  }
  // Les données trop anciennes, en dernier et s'il reste du temps (les rappels passent avant) : seulement là où la direction
  // a allumé l'effacement automatique, et pas plus qu'une part bornée par nuit
  for (const etab of etabs ?? []) {
    if (Date.now() - depart > BUDGET_MS) break;
    try {
      const { donnees } = await lireReglagesEtab(etab.id as string);
      if (!donnees.purge) continue;
      const fait = await purger(etab.id as string, jourLimite(maintenant.jour, donnees.dureeMois));
      compte.effaces.reservations += fait.reservations; compte.effaces.fiches += fait.fiches;
    } catch { compte.effaces.echecs++; console.error("[donnees] effacement de la nuit interrompu"); }
  }
  if (surFermeture) compte.motif ??= "Des réservations de demain tombent sur une fermeture exceptionnelle : aucun rappel pour elles, voyez le cahier.";
  return NextResponse.json(compte, { headers: { "Cache-Control": "no-store" } });
}
