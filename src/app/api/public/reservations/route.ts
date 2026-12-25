import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { compte, estJour, jardinDu, ouverture, type ReglagesResa, type Reservation, type ServiceResa, type StatutResa, type ZoneResa } from "@/lib/reservations";
import { creneauxLibres, repondre, type ContexteDispo } from "@/lib/reservationsDispo";
import {
  ADRESSE_CONTACT, adresseVisiteur, avecTelephone, couvertsMaxEnLigne, doitConfirmer, joursProposables, lienSuivi, maintenantParis, tropDEssais, validerDemandePublique,
  type CleEssai, type DemandePublique,
} from "@/lib/reservationsPublic";
import { lirePlanEtab, lirePrevisions, lireReglagesEtab } from "../../reservations/acces";
import { clientConnu } from "../../reservations/clients";
import { informationDe } from "../../reservations/conservation";
import { absentEnBase, envoyerConfirmation, nouveauJeton, origineSuivi, type Suivi } from "../../reservations/courriel";
import { compterEssais } from "./essais";
import { avecVerrou, BAIL_JOURNEE, VerrouOccupe } from "./verrou";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Réservation en ligne (24/12/2026) : les deux seules routes du cahier ouvertes sans connexion, pour la page /reserver
 * intégrée au site. FERMÉES par défaut : tant que le réglage « ouvert » n'est pas activé dans le cahier, la lecture
 * répond { ouvert: false } et rien d'autre, et aucune demande n'est acceptée.
 * GET ?etab=<slug>&jour=AAAA-MM-JJ&couverts=N : les jours proposables et les horaires libres, et le téléphone du
 *   restaurant s'il est réglé dans le cahier (`etablissement.telephone`, null sinon), et l'information sur les données
 *   (`information` : société responsable, adresse de contact, durée de conservation). Jamais une réservation,
 *   un nom, une table, un plan ni un nombre de couverts pris : seulement des horaires.
 * POST { etab, jour, heure, couverts, nom, prenom, telephone, email, civilite?, jardin_souhaite?, message?, site? } :
 *   une demande. Contrôlée, comptée (essais par adresse de connexion, numéro et e-mail), puis décidée et enregistrée
 *   sous verrou (voir verrou.ts) par le moteur de disponibilité.
 * Les messages d'erreur sont écrits ici : jamais celui de la base. Ceux qui disent « appelez-nous » donnent le numéro du
 * restaurant quand il est réglé (avecTelephone) ; sans numéro, ils restent tels quels.
 */
const SLUG = /^[a-z0-9_-]{1,40}$/;
const FERME = "La réservation en ligne n'est pas encore ouverte.";
const PANNE = "La réservation en ligne ne répond pas pour le moment. Réessayez dans un instant.";
/** Dernier filet : demandes en ligne acceptées au plus sur dix minutes pour un établissement, tous visiteurs confondus */
const MAX_DEMANDES = 20;
const FENETRE_MS = 10 * 60 * 1000;
const TROP = "Trop de demandes en ce moment. Réessayez dans quelques minutes ou appelez-nous.";

const json = (corps: unknown, status = 200) => NextResponse.json(corps, { status, headers: { "Cache-Control": "no-store" } });

type Ouvert = { etabId: string; nom: string; reglages: ReglagesResa };
/**
 * L'établissement de ce slug, s'il est actif et si sa réservation en ligne est ouverte ; null sinon (inconnu, inactif
 * ou fermé : la réponse est la même, pour ne rien apprendre à qui essaie des noms). Lève une erreur si la base ne répond pas.
 */
async function etablissementOuvert(slug: unknown): Promise<Ouvert | null> {
  if (typeof slug !== "string" || !SLUG.test(slug)) return null;
  const { data, error } = await supabaseAdmin.from("etablissements").select("id, nom").eq("slug", slug).eq("actif", true).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const reglages = await lireReglagesEtab(data.id as string);
  return reglages.enLigne.ouvert === true ? { etabId: data.id as string, nom: String(data.nom ?? ""), reglages } : null;
}

type LigneJour = { id: string; jour: string; heure: string; service: ServiceResa; couverts: number; zone: ZoneResa | null; table_label: string | null; statut: StatutResa; telephone?: string | null };
/**
 * Les réservations d'un jour, réduites à ce dont le moteur a besoin : ni nom ni e-mail ne sont lus.
 * Le numéro n'est lu que pour une demande (garde-fou des doublons), jamais pour l'affichage des horaires.
 */
async function reservationsDuJour(etabId: string, jour: string, avecTelephone: boolean): Promise<(Reservation & { telephone: string | null })[]> {
  const colonnes = `id, jour, heure, service, couverts, zone, table_label, statut${avecTelephone ? ", telephone" : ""}`;
  const { data, error } = await supabaseAdmin.from("reservations").select(colonnes).eq("etablissement_id", etabId).eq("jour", jour).limit(2000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as LigneJour[]).map((r) => ({
    id: r.id, jour: r.jour, heure: String(r.heure).slice(0, 5), service: r.service, couverts: r.couverts, zone: r.zone, table_label: r.table_label, statut: r.statut,
    telephone: r.telephone ?? null, nom: "", prenom: null, civilite: null, pris_par: null, email: null, origine: "autre", notes: null, client_id: null,
  }));
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  try {
    const o = await etablissementOuvert(q.get("etab"));
    if (!o) return json({ ouvert: false });
    const maintenant = maintenantParis(new Date());
    const couvertsMax = couvertsMaxEnLigne(o.reglages);
    const jour = q.get("jour"), brut = q.get("couverts") ?? "";
    const couverts = /^\d{1,3}$/.test(brut) ? Number(brut) : NaN;
    let creneaux: { service: ServiceResa; heure: string; statut: "confirmee" | "en_attente" }[] = [];
    // Le jardin de ce jour-là (aujourd'hui tant qu'aucun jour n'est choisi), prévisions comprises : une lecture de la
    // météo en échec ne casse rien, le jardin suit alors sa position réglée
    const jourJardin = estJour(jour) ? jour : maintenant.jour;
    // (lirePrevisions ne lève jamais d'erreur : la lancer sans l'attendre est sans risque). Lue en même temps que le plan et les réservations.
    const previsionsP = lirePrevisions(jourJardin, jourJardin);
    const chercher = estJour(jour) && Number.isInteger(couverts) && couverts >= 1 && couverts <= couvertsMax;
    const [previsions, planEtListe, information] = await Promise.all([previsionsP, chercher ? Promise.all([lirePlanEtab(o.etabId), reservationsDuJour(o.etabId, jour, false)]) : null, informationDe(o.etabId, o.reglages.donnees).catch(() => null)]);
    const reglages: ReglagesResa = { ...o.reglages, previsions };
    const jardinParService = { midi: jardinDu(jourJardin, "midi", reglages).ouvert, soir: jardinDu(jourJardin, "soir", reglages).ouvert };
    if (planEtListe && estJour(jour)) {
      const [{ plan }, liste] = planEtListe;
      const contexte: ContexteDispo = { reglages, plan, liste, maintenant };
      creneaux = creneauxLibres(jour, couverts, contexte).map((c) => ({ service: c.service, heure: c.heure, statut: c.statut }));
    }
    return json({
      ouvert: true, etablissement: { nom: o.nom, telephone: o.reglages.telephoneRestaurant || null }, couvertsMax, jours: joursProposables(o.reglages, maintenant), creneaux,
      // Qui garde les données du client, combien de temps, où écrire : la page l'affiche sous son bouton
      information,
      // Le jardin sert-il ce jour-là ? La page ne pose la question du jardin que pour un service où il est ouvert
      // (`jardinPropose` : sur un service ouvert au moins, pour une page restée sur une version d'avant)
      jardinPropose: (["midi", "soir"] as ServiceResa[]).some((s) => jardinParService[s] && ouverture(jourJardin, s, reglages).ouvert), jardinParService,
    });
  } catch (e) {
    console.error("[reservation en ligne] lecture :", e);
    return json({ error: PANNE }, 503);
  }
}

type Issue = { status: number; corps: Record<string, unknown>; mail?: { etabNom: string; demande: DemandePublique; statut: "confirmee" | "en_attente"; suivi: Suivi; jeton: string | null } };

/**
 * Compte cet essai pour l'adresse de connexion, le numéro et l'e-mail du visiteur, et dit si l'un d'eux en a trop fait
 * sur la fenêtre. Compté avant toute décision : un refus compte autant qu'un succès, pour qu'on ne puisse ni sonder
 * le cahier ni le remplir à la chaîne. La base ne garde que des empreintes, effacées au bout d'un jour.
 */
async function essaisDepasses(etabId: string, req: NextRequest, d: DemandePublique): Promise<boolean> {
  return tropDEssais(await compterEssais<CleEssai>(etabId, { adresse: adresseVisiteur((nom) => req.headers.get(nom)), telephone: d.telephone, email: d.email }));
}

/**
 * La décision et l'écriture, à faire seul sur cette journée (sous verrou) : tout est relu ici, rien n'est repris d'avant.
 * `bailTenu` redemande le bail juste avant d'écrire : s'il a expiré et qu'une autre demande l'a pris, on n'écrit pas.
 */
async function enregistrer(etabSlug: unknown, d: DemandePublique, bailTenu: () => Promise<boolean>): Promise<Issue> {
  const o = await etablissementOuvert(etabSlug);
  if (!o) return { status: 403, corps: { error: FERME } };
  // La page ne propose pas plus : une demande envoyée à la main ne passe pas non plus, même sur un créneau qui accepte un groupe
  if (d.couverts > couvertsMaxEnLigne(o.reglages)) return { status: 409, corps: { error: "Pour un groupe de cette taille, appelez-nous." } };
  const [{ plan }, liste, previsions, recentes] = await Promise.all([
    lirePlanEtab(o.etabId),
    reservationsDuJour(o.etabId, d.jour, true),
    lirePrevisions(d.jour, d.jour),
    supabaseAdmin.from("reservations").select("id", { count: "exact", head: true }).eq("etablissement_id", o.etabId).eq("origine", "en_ligne")
      .gte("created_at", new Date(Date.now() - FENETRE_MS).toISOString()),
  ]);
  if (recentes.error) throw new Error(recentes.error.message);
  if ((recentes.count ?? 0) >= MAX_DEMANDES) return { status: 429, corps: { error: TROP } };
  const maintenant = maintenantParis(new Date());
  const rep = repondre({ jour: d.jour, heure: d.heure, couverts: d.couverts, jardin: d.jardin_souhaite }, { reglages: { ...o.reglages, previsions }, plan, liste, maintenant });
  if (!rep.ok) return { status: 409, corps: { error: rep.message } };
  // Le doublon ne se dit qu'après la décision du moteur, donc pour un horaire à venir et encore réservable : sur un jour
  // passé ou fermé, la réponse est la même que le numéro ait eu une table ou non, et on ne peut pas sonder les venues de quelqu'un
  if (liste.some((r) => r.telephone === d.telephone && r.service === rep.service && compte(r))) {
    return { status: 429, corps: { error: `Une réservation est déjà enregistrée avec ce numéro pour ce service. Pour la modifier, écrivez à ${ADRESSE_CONTACT}.` } };
  }

  // La fiche d'un habitué est seulement retrouvée par son numéro, pour que l'équipe le reconnaisse : rien n'y est écrit,
  // et aucune fiche n'est créée depuis le site (voir clientConnu)
  const clientId = await clientConnu(o.etabId, d.telephone);
  if (!(await bailTenu())) throw new VerrouOccupe();
  const ligne = {
    etablissement_id: o.etabId, jour: d.jour, heure: d.heure, service: rep.service, couverts: d.couverts,
    nom: d.nom, prenom: d.prenom, civilite: d.civilite, telephone: d.telephone, email: d.email, jardin_souhaite: d.jardin_souhaite, notes: d.notes,
    zone: rep.zone, table_label: rep.tables.join(" + "), statut: rep.statut, origine: "en_ligne", pris_par: "Site internet",
    created_by: null, updated_by: null, ...(clientId ? { client_id: clientId } : {}),
  };
  // Le jeton du lien de suivi, tiré ici et jamais rendu dans la réponse : il ne part que dans l'e-mail du client.
  // Tant que la colonne n'existe pas en base (migration « reservations_suivi » non appliquée), la demande s'enregistre sans lui.
  let jeton: string | null = nouveauJeton();
  let { data: cree, error } = await supabaseAdmin.from("reservations").insert({ ...ligne, jeton }).select("id").single();
  if (error && absentEnBase(error)) {
    jeton = null;
    ({ data: cree, error } = await supabaseAdmin.from("reservations").insert(ligne).select("id").single());
  }
  if (error || !cree) throw new Error(error?.message ?? "insertion sans ligne");
  return {
    status: 200, corps: { ok: true, statut: rep.statut, jour: d.jour, heure: d.heure, couverts: d.couverts },
    mail: doitConfirmer({ emailsActifs: o.reglages.enLigne.emails, email: d.email, origine: "en_ligne", statutApres: rep.statut, jour: d.jour, heure: d.heure, maintenant })
      ? { etabNom: o.nom, demande: d, statut: rep.statut, suivi: { reservationId: cree.id as string, etabId: o.etabId }, jeton } : undefined,
  };
}

export async function POST(req: NextRequest) {
  const corps = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const v = validerDemandePublique(corps);
  if ("erreur" in v) return json({ error: v.erreur }, 400);
  const d = v.valeurs;
  // Le téléphone du restaurant, connu une fois ses réglages lus : les messages qui disent « appelez-nous » le donnent
  let telephone = "";
  try {
    const o = await etablissementOuvert(corps?.etab);
    if (!o) return json({ error: FERME }, 403);
    telephone = o.reglages.telephoneRestaurant;
    if (await essaisDepasses(o.etabId, req, d)) return json({ error: avecTelephone(TROP, telephone) }, 429);
    // Un seul bail pour la journée, midi et soir ensemble : le moteur compte les tables prises sur tout le jour
    // (un midi tardif peut chevaucher le début du soir), deux demandes du même jour passent donc l'une après l'autre
    const issue = await avecVerrou(o.etabId, d.jour, BAIL_JOURNEE, (bailTenu) => enregistrer(corps?.etab, d, bailTenu));
    // L'e-mail de confirmation (voir courriel.ts) : son échec ne défait pas la réservation, et le site n'en dit rien
    if (issue.mail) {
      const m = issue.mail;
      await envoyerConfirmation({
        etabNom: m.etabNom, email: m.demande.email, prenom: m.demande.prenom, jour: m.demande.jour, heure: m.demande.heure, couverts: m.demande.couverts,
        statut: m.statut, jardinSouhaite: m.demande.jardin_souhaite, lien: lienSuivi(origineSuivi(), m.jeton), suivi: m.suivi, telephone,
      });
    }
    return json(typeof issue.corps.error === "string" ? { ...issue.corps, error: avecTelephone(issue.corps.error, telephone) } : issue.corps, issue.status);
  } catch (e) {
    if (e instanceof VerrouOccupe) return json({ error: e.message }, 503);
    console.error("[reservation en ligne] demande :", e);
    return json({ error: avecTelephone("Votre demande n'a pas pu être enregistrée. Réessayez dans un instant ou appelez-nous.", telephone) }, 500);
  }
}
