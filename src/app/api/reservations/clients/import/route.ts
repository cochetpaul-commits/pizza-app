import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { LOT_MAX, SOURCE_IMPORT, debit, ecritureImport, validerFicheImport, type FicheEnBase, type FicheImport } from "@/lib/reservationsImport";
import { accesReservations } from "../../acces";
import { absentEnBase } from "../../courriel";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Import du fichier clients de Zenchef (24/12/2026), réservé à la direction (administrateur du groupe) : un manager
 * ne l'a pas. Le navigateur lit le fichier, réunit les fiches d'un même numéro et les envoie par lots.
 *
 * POST { fiches: FicheImport[] } : au plus 500 fiches par appel (LOT_MAX) ; le fichier entier ne passe jamais ici.
 *   Une liste vide ne fait que vérifier que la base est prête.
 * Chaque fiche est REVALIDÉE (validerFicheImport) : numéro renormalisé, types, longueurs, étiquettes bornées.
 * Pour chaque numéro de l'établissement en cours (ecritureImport) :
 *   fiche absente                          → créée, source « zenchef »
 *   fiche d'un import précédent (zenchef)  → mise à jour avec les valeurs du fichier
 *   fiche créée par le cahier (sans source)→ ni nom ni note touchés ; prénom, civilité, e-mail et langue complétés s'ils
 *     sont vides ; venues importées, étiquettes réunies, accords, bloqué et absence posés (l'accord pour les e-mails
 *     seulement s'il vaut pour l'adresse que la fiche garde). Une fiche importée corrigée depuis dans le cahier a perdu
 *     sa marque (rattacherClient) et se traite ainsi. « Bloqué » et les accords (e-mails, SMS) ne se posent qu'au premier
 *     import qui touche la fiche (`importe_le` vide) : ensuite, le choix noté par l'équipe dans le cahier reste. Même au
 *     premier import, un blocage ou un accord déjà posé par l'équipe n'est pas retiré.
 * Les venues sont posées, jamais additionnées : relancer l'import ne crée aucun doublon et ne compte rien deux fois.
 * Réponse 200 : { crees, mis_a_jour, completes, refuses } (refusées : fiche illisible, numéro illisible ou déjà vu dans le
 *   lot, fiche changée par le cahier pendant l'envoi). Seules les fiches réellement écrites sont comptées.
 * 400 lot illisible ou trop gros ; 403 hors direction, ou établissement dont le cahier n'est pas ouvert (Piccola Mia) ; 409 colonnes absentes (migration « reservation_clients_import »
 * non appliquée), rien n'est écrit ; 429 trop d'appels ; 500 échec d'écriture (le lot peut être renvoyé tel quel).
 * Aucune donnée personnelle dans les journaux : seulement le code de l'erreur de la base.
 */
const COLONNES = "id, telephone, source, prenom, civilite, email, langue, etiquettes, visites_importees, absence_importee, bloque, optin_email, optin_email_le, optin_sms, optin_sms_le, importe_le, cree_origine_le";
const PAS_PRETE = "Le fichier clients ne peut pas encore être importé : la base n'est pas prête (migration « reservation_clients_import » à appliquer). Rien n'est enregistré.";
const ECHEC = "Ce lot n'a pas pu être enregistré. Rien n'est perdu : reprenez l'import, il repart de ce lot.";

/** Limite de débit par compte : un import complet fait une soixantaine d'appels. Tenue en mémoire, par instance du serveur. */
const MAX_APPELS = 300, FENETRE_MS = 10 * 60_000;
const appels = new Map<string, number[]>();

const erreur = (message: string, status: number) => NextResponse.json({ error: message }, { status });
const journal = (etape: string, e: { code?: string } | null) => console.error(`[reservations] import clients, ${etape} :`, e?.code ?? "erreur");

/** Exécute `tache` sur chaque élément, quelques-uns à la fois ; rend l'issue de chacun, dans l'ordre */
async function parPetitsGroupes<T, R>(liste: T[], taille: number, tache: (x: T) => Promise<R>): Promise<R[]> {
  const issues: R[] = [];
  for (let i = 0; i < liste.length; i += taille) issues.push(...(await Promise.all(liste.slice(i, i + taille).map(tache))));
  return issues;
}

export async function POST(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.direction) return erreur("L'import du fichier clients est réservé à la direction.", 403);

  // Le cahier n'est tenu qu'à Bello Mio (même règle que l'écran) : un import ne s'écrit pas dans le fichier d'un autre restaurant
  const { data: etab, error: erreurEtab } = await supabaseAdmin.from("etablissements").select("slug").eq("id", a.etabId).maybeSingle();
  if (erreurEtab || !etab) { journal("établissement", erreurEtab); return erreur(ECHEC, 500); }
  if (String(etab.slug ?? "").includes("piccola")) return erreur("Le cahier de réservations n'est pas ouvert pour cet établissement : rien n'est importé.", 403);

  const maintenant = new Date();
  const d = debit(appels.get(a.userId) ?? [], maintenant.getTime(), MAX_APPELS, FENETRE_MS);
  appels.set(a.userId, d.passes);
  if (!d.passe) return erreur("Trop d'envois en peu de temps. Attendez quelques minutes, puis reprenez l'import.", 429);

  const corps = (await req.json().catch(() => null)) as { fiches?: unknown } | null;
  if (!corps || !Array.isArray(corps.fiches)) return erreur("Envoi illisible.", 400);
  if (corps.fiches.length > LOT_MAX) return erreur(`Trop de fiches en un seul envoi : ${LOT_MAX} au plus.`, 400);

  // Revalidation : rien de ce que le navigateur envoie n'est écrit tel quel. Un numéro déjà vu dans le lot est refusé.
  let refuses = 0;
  const fiches = new Map<string, FicheImport>();
  for (const brut of corps.fiches) {
    const f = validerFicheImport(brut, maintenant);
    if (!f || fiches.has(f.telephone)) refuses++; else fiches.set(f.telephone, f);
  }

  // Les fiches déjà en base pour ces numéros. La lecture porte toutes les colonnes de l'import : si l'une manque,
  // la migration n'est pas appliquée et rien n'est écrit.
  const numeros = [...fiches.keys()];
  const enBase = new Map<string, FicheEnBase>();
  if (numeros.length === 0) {
    const { error } = await supabaseAdmin.from("reservation_clients").select(COLONNES).eq("etablissement_id", a.etabId).limit(1);
    if (error) { if (absentEnBase(error)) return erreur(PAS_PRETE, 409); journal("lecture", error); return erreur(ECHEC, 500); }
  }
  for (let i = 0; i < numeros.length; i += 100) {
    const { data, error } = await supabaseAdmin.from("reservation_clients").select(COLONNES).eq("etablissement_id", a.etabId).in("telephone", numeros.slice(i, i + 100));
    if (error) { if (absentEnBase(error)) return erreur(PAS_PRETE, 409); journal("lecture", error); return erreur(ECHEC, 500); }
    for (const l of (data ?? []) as unknown as (FicheEnBase & { telephone: string })[]) enBase.set(l.telephone, l);
  }

  const instant = maintenant.toISOString();
  const aCreer: Record<string, unknown>[] = [];
  const aModifier: { id: string; action: "mettre_a_jour" | "completer"; valeurs: Record<string, unknown> }[] = [];
  for (const f of fiches.values()) {
    const connue = enBase.get(f.telephone) ?? null;
    const e = ecritureImport(connue, f, instant);
    if (e.action === "creer" || !connue) aCreer.push({ ...e.valeurs, etablissement_id: a.etabId });
    else aModifier.push({ id: connue.id, action: e.action, valeurs: e.valeurs });
  }

  // Les nouvelles fiches en une écriture. Un numéro créé entre-temps par le cahier n'est pas écrasé : il est laissé
  // tel quel, et compté comme refusé (un nouvel import le complétera).
  let crees = 0;
  if (aCreer.length > 0) {
    const { data, error } = await supabaseAdmin.from("reservation_clients").upsert(aCreer, { onConflict: "etablissement_id,telephone", ignoreDuplicates: true }).select("id");
    if (error) { if (absentEnBase(error)) return erreur(PAS_PRETE, 409); journal("création", error); return erreur(ECHEC, 500); }
    crees = (data ?? []).length;
    refuses += aCreer.length - crees;
  }

  // Les fiches déjà là, une par une : celle d'un import précédent n'est réécrite que si elle porte encore sa marque,
  // celle du cahier que si elle n'en porte toujours pas. Une fiche dont la marque a changé entre la lecture et
  // l'écriture n'est pas touchée : elle est comptée comme refusée, pas comme écrite (un nouvel import la reprendra).
  const issues = await parPetitsGroupes(aModifier, 10, async (m): Promise<"ecrite" | "intacte" | "erreur"> => {
    const q = supabaseAdmin.from("reservation_clients").update(m.valeurs).eq("id", m.id).eq("etablissement_id", a.etabId);
    const { data, error } = await (m.action === "mettre_a_jour" ? q.eq("source", SOURCE_IMPORT) : q.is("source", null)).select("id");
    if (error) { journal("mise à jour", error); return "erreur"; }
    return (data ?? []).length > 0 ? "ecrite" : "intacte";
  });
  if (issues.includes("erreur")) return erreur(ECHEC, 500);
  const ecrites = (action: "mettre_a_jour" | "completer") => aModifier.filter((m, i) => m.action === action && issues[i] === "ecrite").length;

  return NextResponse.json({ crees, mis_a_jour: ecrites("mettre_a_jour"), completes: ecrites("completer"), refuses: refuses + issues.filter((x) => x === "intacte").length });
}
