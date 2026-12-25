import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import {
  ADRESSE_CONTACT, MAX_ESSAIS_SUIVI, actionsSuivi, adresseVisiteur, estJeton, etatSuivi, lienPerime, maintenantParis, prenomPourCourriel, texteAnnulation,
} from "@/lib/reservationsPublic";
import { sousOption, type Reservation } from "@/lib/reservations";
import { PROPOSITION_VIDE, ecritureAcceptation, propositionEnAttente, tableApresAcceptation } from "@/lib/reservationsEchanges";
import { lirePlanEtab, lireReglagesEtab } from "../../../reservations/acces";
import { absentEnBase, envoyerSuivi, noterGeste, retirerDuJournal } from "../../../reservations/courriel";
import { compterEssais } from "../essais";

import { informationDe } from "../../../reservations/conservation";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Suivi d'une réservation par le client (24/12/2026), pour la page /reserver/suivi : ouverte sans connexion, mais
 * seulement à qui tient le jeton secret reçu par e-mail. Elle vaut pour une réservation qui existe déjà : elle répond
 * donc même quand la réservation en ligne est fermée.
 * GET ?r=<jeton> : { etablissement: { nom, telephone }, prenom, jour, heure, couverts, etat, annulable, reconfirmable, proposition }.
 *   `proposition` : { jour, heure } quand le restaurant propose un nouvel horaire et que le client n'a pas encore répondu ; null sinon
 *   (jamais de proposition éteinte : réservation plus attendue, heure d'origine ou heure proposée passée).
 *   `telephone` est celui du restaurant (réglage du cahier), null tant qu'il n'est pas saisi. Rien d'autre : ni nom de famille, ni téléphone, ni e-mail, ni table, ni note. Jeton mal formé ou inconnu : même 404.
 *   Le lien ne vaut pas pour toujours : trente jours après le repas (JOURS_LIEN_SUIVI), il répond le même 404.
 *   L'état se lit « passée » dès que l'heure du repas est passée, sauf pour une réservation annulée.
 * POST { r, action: "annuler" | "reconfirmer" } : relit la réservation, vérifie ce qui est permis (actionsSuivi), écrit
 *   l'état seulement s'il n'a pas changé entre-temps, note le geste au journal, répond { ok: true, etat }.
 *   Geste impossible : 409. Après une annulation, un e-mail la confirme au client si les e-mails sont actifs.
 *   L'annulation vide aussi le nouvel horaire proposé, s'il y en avait un.
 * POST { r, action: "accepter_horaire", jour, heure } : le client accepte le nouvel horaire que la page affichait (`jour`,
 *   `heure`). Le jour et l'heure de la réservation ne changent QUE si cette proposition est encore celle rangée sur la
 *   réservation, qu'elle attend toujours (propositionEnAttente) et que ni l'état ni l'horaire n'ont changé entre-temps
 *   (écriture conditionnelle). La table est gardée si elle est libre au nouvel horaire, retirée sinon
 *   (tableApresAcceptation : le cahier signale alors la réservation « sans table »). La proposition est vidée.
 *   Répond { ok: true, etat, jour, heure }.
 * POST { r, action: "garder_horaire" } : le client garde son horaire ; la proposition est vidée, rien d'autre ne change.
 *   Proposition retirée, éteinte ou remplacée entre-temps : 409, et la page relit.
 * Les essais sont comptés par adresse de connexion ; les messages sont écrits ici, jamais celui de la base.
 */
const INCONNU = "Ce lien n'est plus valable.";
const PANNE = "Le suivi de votre réservation ne répond pas pour le moment. Réessayez dans un instant.";
const TROP = `Trop de demandes en ce moment. Réessayez dans quelques minutes ou écrivez à ${ADRESSE_CONTACT}.`;

const json = (corps: unknown, status = 200) => NextResponse.json(corps, { status, headers: { "Cache-Control": "no-store" } });

type Lue = {
  id: string; etablissement_id: string; prenom: string | null; email: string | null; origine: string | null; jour: string; heure: string; couverts: number; statut: string;
  table_label: string | null; proposition_jour?: string | null; proposition_heure?: string | null; option_jusqu_au?: string | null;
};
const A_LIRE = "id, etablissement_id, prenom, email, origine, jour, heure, couverts, statut, table_label";
/** La réservation de ce jeton, ou null (jeton inconnu, ou colonne pas encore en base). Lève une erreur si la base ne répond pas. */
async function lire(jeton: string): Promise<Lue | null> {
  const chercher = (colonnes: string) => supabaseAdmin.from("reservations").select(colonnes).eq("jeton", jeton.toLowerCase()).maybeSingle();
  let { data, error } = await chercher(`${A_LIRE}, proposition_jour, proposition_heure, option_jusqu_au`);
  // Limite d'option pas encore en base (migration « reservations_etiquettes_couleur_option ») : personne n'est sous option
  if (error && absentEnBase(error)) ({ data, error } = await chercher(`${A_LIRE}, proposition_jour, proposition_heure`));
  // Colonnes de la proposition pas encore en base (migration « reservations_messages ») : le suivi répond comme avant
  if (error && absentEnBase(error)) ({ data, error } = await chercher(A_LIRE));
  if (error) { if (absentEnBase(error)) return null; throw new Error(error.message); }
  const lue = data as unknown as Lue | null;
  return lue ? { ...lue, heure: String(lue.heure).slice(0, 5) } : null;
}

/** Compte cet essai pour l'adresse de connexion du visiteur, et dit s'il en a trop fait sur la fenêtre */
async function tropDEssaisSuivi(etabId: string, req: NextRequest): Promise<boolean> {
  const compteurs = await compterEssais<"suivi">(etabId, { suivi: adresseVisiteur((nom) => req.headers.get(nom)) });
  return (compteurs.suivi ?? 0) > MAX_ESSAIS_SUIVI;
}

async function nomEtablissement(etabId: string): Promise<string> {
  const { data, error } = await supabaseAdmin.from("etablissements").select("nom").eq("id", etabId).maybeSingle();
  if (error) throw new Error(error.message);
  return String(data?.nom ?? "");
}

export async function GET(req: NextRequest) {
  const r = req.nextUrl.searchParams.get("r");
  if (!estJeton(r)) return json({ error: INCONNU }, 404);
  try {
    const resa = await lire(r);
    const maintenant = maintenantParis(new Date());
    if (!resa || lienPerime(resa.jour, maintenant.jour)) return json({ error: INCONNU }, 404);
    if (await tropDEssaisSuivi(resa.etablissement_id, req)) return json({ error: TROP }, 429);
    // Le téléphone du restaurant accompagne la page s'il est réglé ; des réglages illisibles ne cassent pas le suivi
    const [nom, reglages] = await Promise.all([nomEtablissement(resa.etablissement_id), lireReglagesEtab(resa.etablissement_id).catch(() => null)]);
    const telephone = reglages?.telephoneRestaurant || null;
    const information = reglages ? await informationDe(resa.etablissement_id, reglages.donnees).catch(() => null) : null;
    const quand = { statut: resa.statut, jour: resa.jour, heure: resa.heure, maintenant };
    return json({
      etablissement: { nom, telephone }, information, prenom: prenomPourCourriel(resa.prenom), jour: resa.jour, heure: resa.heure, couverts: resa.couverts,
      // Sous option : « en attente de confirmation », et rien à reconfirmer. La limite ne sort pas d'ici.
      etat: etatSuivi({ ...quand, option: resa.option_jusqu_au }), ...actionsSuivi(quand), ...(sousOption(resa) ? { reconfirmable: false } : {}), proposition: propositionEnAttente(resa, maintenant),
    });
  } catch (e) {
    console.error("[reservation suivi] lecture :", e instanceof Error ? e.message : "");
    return json({ error: PANNE }, 503);
  }
}

/** Pourquoi le geste n'est pas possible, en mots simples */
function refus(action: "annuler" | "reconfirmer", statut: string): string {
  if (statut === "annulee") return "Cette réservation est déjà annulée.";
  if (action === "reconfirmer" && statut === "reconfirmee") return "Votre venue est déjà confirmée.";
  if (action === "reconfirmer" && (statut === "en_attente" || statut === "confirmee")) return "Cette réservation n'a pas besoin d'être confirmée à nouveau.";
  return action === "annuler"
    ? `Cette réservation ne peut plus être annulée ici. Écrivez à ${ADRESSE_CONTACT}.`
    : `Cette réservation ne peut plus être confirmée ici. Écrivez à ${ADRESSE_CONTACT}.`;
}

// La page relit seule après un refus : ces phrases restent vraies au-dessus de la réservation relue, quel que soit son état
const PLUS_VALABLE = "Cette proposition n'est plus valable. Voici votre réservation telle qu'elle est maintenant.";
const CHANGEE = "Votre réservation vient de changer. La voici telle qu'elle est maintenant.";
/**
 * La réponse du client à un nouvel horaire proposé. Rien ne s'écrit si la proposition n'est plus celle que la page
 * affichait, si elle s'est éteinte, ou si la réservation a changé entre la lecture et l'écriture.
 */
async function repondreHoraire(resa: Lue, action: "accepter_horaire" | "garder_horaire", corps: Record<string, unknown>, maintenant: { jour: string; heure: string }) {
  const p = propositionEnAttente(resa, maintenant);
  if (!p) return json({ error: PLUS_VALABLE }, 409);
  // La proposition que la page montrait : exigée pour accepter, comparée si elle est donnée pour garder
  const montree = typeof corps.jour === "string" && typeof corps.heure === "string" ? { jour: corps.jour, heure: corps.heure.slice(0, 5) } : null;
  if (action === "accepter_horaire" && !montree) return json({ error: "Cette action n'est pas reconnue." }, 400);
  if (montree && (montree.jour !== p.jour || montree.heure !== p.heure)) return json({ error: "Le restaurant vient de changer sa proposition. La voici." }, 409);

  const suivi = { reservationId: resa.id, etabId: resa.etablissement_id };
  const ecrire = async (valeurs: Record<string, unknown>) => {
    const { data, error } = await supabaseAdmin.from("reservations").update({ ...valeurs, updated_by: null, updated_at: new Date().toISOString() })
      .eq("id", resa.id).eq("statut", resa.statut).eq("jour", resa.jour).eq("heure", resa.heure).eq("proposition_jour", p.jour).eq("proposition_heure", p.heure).select("id").maybeSingle();
    if (error) throw new Error(error.message);
    return !!data;
  };
  if (action === "garder_horaire") {
    if (!(await ecrire({ ...PROPOSITION_VIDE }))) return json({ error: CHANGEE }, 409);
    await noterGeste(suivi, "proposition_refusee");
    return json({ ok: true, etat: etatSuivi({ statut: resa.statut, jour: resa.jour, heure: resa.heure, maintenant, option: resa.option_jusqu_au }), jour: resa.jour, heure: resa.heure });
  }
  // La table suit si elle est libre et ouverte au nouvel horaire : il faut les réglages (durées, heures des tables), le plan et les réservations de
  // ce jour-là. Illisibles : rien n'est changé, la page dit de réessayer.
  const [reglages, { data: duJour, error }, { plan }] = await Promise.all([
    lireReglagesEtab(resa.etablissement_id),
    supabaseAdmin.from("reservations").select("id, jour, heure, service, couverts, statut, table_label").eq("etablissement_id", resa.etablissement_id).eq("jour", p.jour).limit(2000),
    lirePlanEtab(resa.etablissement_id),
  ]);
  if (error) throw new Error(error.message);
  const liste = ((duJour ?? []) as unknown as Reservation[]).map((x) => ({ ...x, heure: String(x.heure).slice(0, 5) }));
  const table = tableApresAcceptation(resa, p, liste, plan, reglages, maintenant);
  const { valeurs, retirerRappel } = ecritureAcceptation(resa, p, table);
  if (!(await ecrire(valeurs))) return json({ error: CHANGEE }, 409);
  // Le jour a changé : le rappel de la veille valait pour l'ancienne date, il repartira pour la nouvelle
  if (retirerRappel) await retirerDuJournal(resa.id, "rappel");
  await noterGeste(suivi, "proposition_acceptee");
  const statut = typeof valeurs.statut === "string" ? valeurs.statut : resa.statut;
  return json({ ok: true, etat: etatSuivi({ statut, jour: p.jour, heure: p.heure, maintenant, option: resa.option_jusqu_au }), jour: p.jour, heure: p.heure });
}

export async function POST(req: NextRequest) {
  const corps = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const r = corps?.r, action = corps?.action;
  if (!estJeton(r)) return json({ error: INCONNU }, 404);
  if (action !== "annuler" && action !== "reconfirmer" && action !== "accepter_horaire" && action !== "garder_horaire") return json({ error: "Cette action n'est pas reconnue." }, 400);
  try {
    const resa = await lire(r);
    const maintenant = maintenantParis(new Date());
    if (!resa || lienPerime(resa.jour, maintenant.jour)) return json({ error: INCONNU }, 404);
    if (await tropDEssaisSuivi(resa.etablissement_id, req)) return json({ error: TROP }, 429);
    if (action === "accepter_horaire" || action === "garder_horaire") return await repondreHoraire(resa, action, corps ?? {}, maintenant);
    const possibles = actionsSuivi({ statut: resa.statut, jour: resa.jour, heure: resa.heure, maintenant }), permis = { ...possibles, reconfirmable: possibles.reconfirmable && !sousOption(resa) };
    if (!(action === "annuler" ? permis.annulable : permis.reconfirmable)) return json({ error: refus(action, resa.statut) }, 409);

    // L'état ne s'écrit que s'il est encore celui qu'on vient de lire : un geste de l'équipe au même instant n'est pas écrasé
    const vers = action === "annuler" ? "annulee" : "reconfirmee";
    // Une annulation vide aussi le nouvel horaire proposé : si l'équipe rétablit la réservation, l'ancien bouton
    // « J'accepte » ne doit plus rien changer. Seulement quand la ligne lue en porte un (colonnes présentes en base).
    const vider = action === "annuler" && (resa.proposition_jour != null || resa.proposition_heure != null) ? PROPOSITION_VIDE : {};
    const { data: ecrit, error } = await supabaseAdmin.from("reservations").update({ statut: vers, ...vider, updated_by: null, updated_at: new Date().toISOString() })
      .eq("id", resa.id).eq("statut", resa.statut).select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!ecrit) return json({ error: CHANGEE }, 409);
    const suivi = { reservationId: resa.id, etabId: resa.etablissement_id };
    await noterGeste(suivi, action === "annuler" ? "annulation_client" : "reconfirmation_client");

    // L'e-mail qui confirme l'annulation : son échec ne défait rien, et la page n'en dit rien
    if (action === "annuler" && typeof resa.email === "string" && resa.email.trim() && resa.origine !== "sur_place") {
      try {
        const [reglages, etabNom] = await Promise.all([lireReglagesEtab(resa.etablissement_id), nomEtablissement(resa.etablissement_id)]);
        if (reglages.enLigne.emails === true) {
          await envoyerSuivi({
            type: "annulation", suivi, etabNom, email: resa.email.trim(),
            courriel: texteAnnulation({ etabNom, prenom: prenomPourCourriel(resa.prenom), jour: resa.jour, heure: resa.heure, couverts: resa.couverts, telephone: reglages.telephoneRestaurant }),
          });
        }
      } catch (e) {
        console.error("[reservation suivi] e-mail d'annulation :", e instanceof Error ? e.message : "");
      }
    }
    return json({ ok: true, etat: etatSuivi({ statut: vers, jour: resa.jour, heure: resa.heure, maintenant }) });
  } catch (e) {
    console.error("[reservation suivi] geste :", e instanceof Error ? e.message : "");
    return json({ error: PANNE }, 503);
  }
}
