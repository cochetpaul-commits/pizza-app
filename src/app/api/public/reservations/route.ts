import { createHmac } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { destinatairesBloques } from "@/lib/envoiGardeFou";
import { compte, estJour, type ReglagesResa, type Reservation, type ServiceResa, type StatutResa, type ZoneResa } from "@/lib/reservations";
import { creneauxLibres, repondre, type ContexteDispo } from "@/lib/reservationsDispo";
import {
  ADRESSE_CONTACT, FENETRE_ESSAIS_SECONDES, adresseVisiteur, couvertsMaxEnLigne, joursProposables, maintenantParis, texteConfirmation, tropDEssais, validerDemandePublique,
  type CleEssai, type DemandePublique,
} from "@/lib/reservationsPublic";
import { lirePlanEtab, lireReglagesEtab } from "../../reservations/acces";
import { clientConnu } from "../../reservations/clients";
import { avecVerrou, BAIL_JOURNEE, VerrouOccupe } from "./verrou";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Réservation en ligne (24/12/2026) : les deux seules routes du cahier ouvertes sans connexion, pour la page /reserver
 * intégrée au site. FERMÉES par défaut : tant que le réglage « ouvert » n'est pas activé dans le cahier, la lecture
 * répond { ouvert: false } et rien d'autre, et aucune demande n'est acceptée.
 * GET ?etab=<slug>&jour=AAAA-MM-JJ&couverts=N : les jours proposables et les horaires libres. Jamais une réservation,
 *   un nom, une table, un plan ni un nombre de couverts pris : seulement des horaires.
 * POST { etab, jour, heure, couverts, nom, prenom, telephone, email, civilite?, jardin_souhaite?, message?, site? } :
 *   une demande. Contrôlée, comptée (essais par adresse de connexion, numéro et e-mail), puis décidée et enregistrée
 *   sous verrou (voir verrou.ts) par le moteur de disponibilité.
 * Les messages d'erreur sont écrits ici : jamais celui de la base.
 */
const SLUG = /^[a-z0-9_-]{1,40}$/;
const FERME = "La réservation en ligne n'est pas encore ouverte.";
const PANNE = "La réservation en ligne ne répond pas pour le moment. Réessayez dans un instant.";
/** Dernier filet : demandes en ligne acceptées au plus sur dix minutes pour un établissement, tous visiteurs confondus */
const MAX_DEMANDES = 20;
const FENETRE_MS = 10 * 60 * 1000;
const TROP = "Trop de demandes en ce moment. Réessayez dans quelques minutes ou appelez-nous.";
const FROM_EMAIL = process.env.RESEND_FROM ?? "commande@bellomio.fr";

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
    if (estJour(jour) && Number.isInteger(couverts) && couverts >= 1 && couverts <= couvertsMax) {
      const [{ plan }, liste] = await Promise.all([lirePlanEtab(o.etabId), reservationsDuJour(o.etabId, jour, false)]);
      const contexte: ContexteDispo = { reglages: o.reglages, plan, liste, maintenant };
      creneaux = creneauxLibres(jour, couverts, contexte).map((c) => ({ service: c.service, heure: c.heure, statut: c.statut }));
    }
    return json({
      ouvert: true, etablissement: { nom: o.nom }, couvertsMax, jours: joursProposables(o.reglages, maintenant), creneaux,
      // Le jardin sert-il en ce moment ? La page ne pose la question du jardin que dans ce cas
      jardinPropose: o.reglages.jardinOuvert,
    });
  } catch (e) {
    console.error("[reservation en ligne] lecture :", e);
    return json({ error: PANNE }, 503);
  }
}

type Issue = { status: number; corps: Record<string, unknown>; mail?: { etabNom: string; demande: DemandePublique; statut: "confirmee" | "en_attente" } };

/**
 * Compte cet essai pour l'adresse de connexion, le numéro et l'e-mail du visiteur, et dit si l'un d'eux en a trop fait
 * sur la fenêtre. Compté avant toute décision : un refus compte autant qu'un succès, pour qu'on ne puisse ni sonder
 * le cahier ni le remplir à la chaîne. La base ne garde que des empreintes, effacées au bout d'un jour.
 */
async function essaisDepasses(etabId: string, req: NextRequest, d: DemandePublique): Promise<boolean> {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const valeurs: Partial<Record<CleEssai, string | null>> = { adresse: adresseVisiteur((nom) => req.headers.get(nom)), telephone: d.telephone, email: d.email };
  const cles = new Map<string, CleEssai>();
  for (const [type, valeur] of Object.entries(valeurs) as [CleEssai, string | null][]) {
    if (valeur) cles.set(`${type}:${createHmac("sha256", secret).update(`${type}:${valeur}`).digest("hex").slice(0, 40)}`, type);
  }
  const { data, error } = await supabaseAdmin.rpc("noter_essais_reservation", { p_etab: etabId, p_cles: [...cles.keys()], p_secondes: FENETRE_ESSAIS_SECONDES });
  if (error) throw new Error(error.message);
  const compteurs: Partial<Record<CleEssai, number>> = {};
  for (const l of (data ?? []) as { cle: string; essais: number }[]) {
    const type = cles.get(l.cle);
    if (type) compteurs[type] = Number(l.essais) || 0;
  }
  return tropDEssais(compteurs);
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
  const [{ plan }, liste, recentes] = await Promise.all([
    lirePlanEtab(o.etabId),
    reservationsDuJour(o.etabId, d.jour, true),
    supabaseAdmin.from("reservations").select("id", { count: "exact", head: true }).eq("etablissement_id", o.etabId).eq("origine", "en_ligne")
      .gte("created_at", new Date(Date.now() - FENETRE_MS).toISOString()),
  ]);
  if (recentes.error) throw new Error(recentes.error.message);
  if ((recentes.count ?? 0) >= MAX_DEMANDES) return { status: 429, corps: { error: TROP } };
  const rep = repondre({ jour: d.jour, heure: d.heure, couverts: d.couverts }, { reglages: o.reglages, plan, liste, maintenant: maintenantParis(new Date()) });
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
  const { error } = await supabaseAdmin.from("reservations").insert({
    etablissement_id: o.etabId, jour: d.jour, heure: d.heure, service: rep.service, couverts: d.couverts,
    nom: d.nom, prenom: d.prenom, civilite: d.civilite, telephone: d.telephone, email: d.email, jardin_souhaite: d.jardin_souhaite, notes: d.notes,
    zone: rep.zone, table_label: rep.tables.join(" + "), statut: rep.statut, origine: "en_ligne", pris_par: "Site internet",
    created_by: null, updated_by: null, ...(clientId ? { client_id: clientId } : {}),
  });
  if (error) throw new Error(error.message);
  return {
    status: 200, corps: { ok: true, statut: rep.statut, jour: d.jour, heure: d.heure, couverts: d.couverts },
    mail: o.reglages.enLigne.emails === true ? { etabNom: o.nom, demande: d, statut: rep.statut } : undefined,
  };
}

/** L'e-mail de confirmation. Il ne part que si le réglage le demande et si la clé d'envoi existe ; son échec ne défait pas la réservation. */
async function envoyerConfirmation(m: NonNullable<Issue["mail"]>): Promise<void> {
  const cle = process.env.RESEND_API_KEY;
  if (!cle) return;
  // Hors production (aperçu, poste local), rien ne part vers une adresse extérieure
  if (destinatairesBloques([m.demande.email]).length > 0) return;
  try {
    const { objet, texte, html } = texteConfirmation({
      etabNom: m.etabNom, prenom: m.demande.prenom, jour: m.demande.jour, heure: m.demande.heure, couverts: m.demande.couverts,
      statut: m.statut, jardinSouhaite: m.demande.jardin_souhaite,
    });
    const { error } = await new Resend(cle).emails.send({ from: `${m.etabNom} <${FROM_EMAIL}>`, to: [m.demande.email], replyTo: ADRESSE_CONTACT, subject: objet, text: texte, html });
    if (error) console.error("[reservation en ligne] e-mail non envoyé :", error);
  } catch (e) {
    console.error("[reservation en ligne] e-mail non envoyé :", e);
  }
}

export async function POST(req: NextRequest) {
  const corps = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const v = validerDemandePublique(corps);
  if ("erreur" in v) return json({ error: v.erreur }, 400);
  const d = v.valeurs;
  try {
    const o = await etablissementOuvert(corps?.etab);
    if (!o) return json({ error: FERME }, 403);
    if (await essaisDepasses(o.etabId, req, d)) return json({ error: TROP }, 429);
    // Un seul bail pour la journée, midi et soir ensemble : le moteur compte les tables prises sur tout le jour
    // (un midi tardif peut chevaucher le début du soir), deux demandes du même jour passent donc l'une après l'autre
    const issue = await avecVerrou(o.etabId, d.jour, BAIL_JOURNEE, (bailTenu) => enregistrer(corps?.etab, d, bailTenu));
    if (issue.mail) await envoyerConfirmation(issue.mail);
    return json(issue.corps, issue.status);
  } catch (e) {
    if (e instanceof VerrouOccupe) return json({ error: e.message }, 503);
    console.error("[reservation en ligne] demande :", e);
    return json({ error: "Votre demande n'a pas pu être enregistrée. Réessayez dans un instant ou appelez-nous." }, 500);
  }
}
