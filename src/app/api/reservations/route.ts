import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { STATUTS, VENUS, type StatutResa, champManquant, suiteModification, estPassage, decalerJour, estJour, normaliserTelephone, validerSaisie, type SaisieResa } from "@/lib/reservations";
import { accesReservations as acces, lireCapacites, lirePlanEtab, lireReglagesAvecMeteo, lireReglagesEtab } from "./acces";
import { doitConfirmer, lienSuivi, maintenantParis, prenomPourCourriel } from "@/lib/reservationsPublic";
import { clientConnu, rattacherClient } from "./clients";
import { absentEnBase, envoyerConfirmation, jetonDe, nouveauJeton, origineSuivi, retirerDuJournal, type IssueCourriel } from "./courriel";
import { lireJournalDe, lireJournalPeriode } from "./journal";

export const runtime = "nodejs";

/**
 * Cahier de réservations (23/12/2026). Les tables n'ont aucune règle de lecture côté navigateur
 * (données personnelles des clients) : tout passe ici, avec l'autorisation « Cahier de réservations ».
 * GET ?du=AAAA-MM-JJ&au=AAAA-MM-JJ : les réservations de la période, les places et les réglages de l'établissement.
 *   Chaque réservation porte son `journal` (e-mails envoyés, gestes du client : type, issue, cree_le), vide s'il est illisible.
 * GET ?telephone=… : le client connu sous ce numéro, ses venues (celles du cahier et celles reprises de l'ancien outil,
 *   `visites_importees`), sa dernière visite, et ce que l'import a repris : prénom, étiquettes, bloqué, déjà pas venu,
 *   langue, accord pour les e-mails d'information.
 * POST { jour, heure, couverts, nom, … } : nouvelle réservation. PATCH { id, … } : modification ou statut.
 * E-mail de confirmation (réglage « Envoyer un e-mail de confirmation au client ») : il part après l'écriture quand
 * `doitConfirmer` le dit, et la réponse porte courriel: "envoye" | "non_envoye" | "aucun". `sans_courriel: true` dans le
 * corps l'évite pour cette écriture (rien n'en est gardé). « aucun » aussi quand cet e-mail est déjà parti pour cette
 * réservation (le journal n'en laisse partir qu'un). L'e-mail porte le lien de suivi du client quand l'adresse publique
 * de l'appli est réglée. Chaque réservation créée ici reçoit un jeton de suivi, sauf un client de passage ; le jeton
 * n'est JAMAIS rendu au navigateur (il n'est pas dans COLONNES).
 * Les champs obligatoires (réglages) sont exigés ici aussi, pas seulement à l'écran.
 * DELETE ?id=… : suppression (erreur de saisie ; une annulation se note par le statut).
 */
const COLONNES = "id, jour, heure, service, couverts, nom, prenom, civilite, pris_par, jardin_souhaite, telephone, email, zone, table_label, statut, origine, notes, client_id, created_at";
/** Ce que l'import du fichier clients a ajouté à la fiche, lu pour le cahier seulement (jamais pour la page publique) */
const COLONNES_IMPORT = "prenom, visites_importees, absence_importee, bloque, etiquettes, langue, optin_email, optin_email_le";
type FicheClient = {
  id: string; nom: string; telephone: string; email: string | null; notes: string | null;
  prenom?: string | null; visites_importees?: number | null; absence_importee?: boolean | null; bloque?: boolean | null;
  etiquettes?: string[] | null; langue?: string | null; optin_email?: boolean | null; optin_email_le?: string | null;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Les prénoms de l'équipe en poste, pour désigner qui prend la réservation. Deux mêmes prénoms : l'initiale du nom
 * les départage. Liste vide si la lecture échoue : l'écran laisse alors saisir le prénom à la main.
 */
async function lireEquipe(etabId: string): Promise<string[]> {
  if (!UUID.test(etabId)) return [];
  const { data } = await supabaseAdmin.from("employes").select("prenom, nom").eq("actif", true)
    .or(`etablissement_id.eq.${etabId},etablissements_ids.cs.{${etabId}}`).limit(500);
  const gens = (data ?? []).map((e) => ({ prenom: String(e.prenom ?? "").trim(), nom: String(e.nom ?? "").trim() })).filter((e) => e.prenom);
  const compte = new Map<string, number>();
  for (const e of gens) compte.set(e.prenom.toLowerCase(), (compte.get(e.prenom.toLowerCase()) ?? 0) + 1);
  const court = (e: { prenom: string; nom: string }) => ((compte.get(e.prenom.toLowerCase()) ?? 0) > 1 && e.nom ? `${e.prenom} ${e.nom[0].toUpperCase()}.` : e.prenom);
  // Même prénom et même initiale : le nom entier
  const courts = gens.map(court);
  const noms = gens.map((e, i) => (courts.indexOf(courts[i]) !== courts.lastIndexOf(courts[i]) && e.nom ? `${e.prenom} ${e.nom}` : courts[i]));
  return [...new Set(noms)].sort((a, b) => a.localeCompare(b, "fr"));
}

const heureCourte = <T extends { heure: string }>(r: T): T => ({ ...r, heure: String(r.heure).slice(0, 5) });

const noteClientDe = (corps: Record<string, unknown>): string | null | undefined => {
  if (!("note_client" in corps)) return undefined;
  const s = typeof corps.note_client === "string" ? corps.note_client.trim().slice(0, 500) : "";
  return s || null;
};

/** La règle `doitConfirmer` pour une ligne du cahier, à l'heure qu'il est à Paris */
const aConfirmer = (emailsActifs: boolean, r: LigneEcrite, statutAvant: string | null, sansCourriel: boolean): boolean =>
  doitConfirmer({ emailsActifs, email: r.email, origine: r.origine, statutAvant, statutApres: r.statut, jour: r.jour, heure: r.heure, maintenant: maintenantParis(new Date()), sansCourriel });

type LigneEcrite = { id: string; jour: string; heure: string; couverts: number; prenom: string | null; email: string | null; origine: string | null; statut: string; jardin_souhaite: boolean | null };
/**
 * Après une écriture réussie : l'e-mail de confirmation, si la règle le demande. « aucun » : rien n'était à envoyer.
 * Rien ici ne fait échouer la réservation, déjà enregistrée ; le nom de l'établissement vient de sa fiche.
 */
async function confirmerParCourriel(etabId: string, regles: { emails: boolean; telephone: string }, r: LigneEcrite, statutAvant: string | null, sansCourriel: boolean): Promise<IssueCourriel | "aucun"> {
  if (!aConfirmer(regles.emails, r, statutAvant, sansCourriel)) return "aucun";
  try {
    const { data: etab, error } = await supabaseAdmin.from("etablissements").select("nom").eq("id", etabId).maybeSingle();
    if (error) throw new Error(error.message);
    // Le lien de suivi : une réservation d'avant le suivi reçoit son jeton ici ; sans origine connue, pas de lien
    const origine = origineSuivi();
    const lien = origine ? lienSuivi(origine, await jetonDe(r.id)) : null;
    return await envoyerConfirmation({
      etabNom: String(etab?.nom ?? ""), email: (r.email as string).trim(), prenom: prenomPourCourriel(r.prenom), jour: r.jour, heure: String(r.heure).slice(0, 5), couverts: r.couverts,
      statut: r.statut as "confirmee" | "en_attente", jardinSouhaite: r.jardin_souhaite === true, lien, suivi: { reservationId: r.id, etabId }, telephone: regles.telephone,
    });
  } catch (e) {
    console.error("[reservations] e-mail non envoyé :", e);
    return "non_envoye";
  }
}

export async function GET(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  const q = req.nextUrl.searchParams;

  const brut = q.get("telephone");
  if (brut != null) {
    const telephone = normaliserTelephone(brut);
    if (!telephone) return NextResponse.json({ client: null });
    // Les colonnes de l'import (prénom, venues d'avant le cahier, étiquettes, bloqué…) : tant que la migration
    // « reservation_clients_import » n'est pas appliquée, la fiche se lit comme avant, sans elles
    const fiche = (colonnes: string) => supabaseAdmin.from("reservation_clients").select(colonnes).eq("etablissement_id", a.etabId).eq("telephone", telephone).maybeSingle();
    let lue = await fiche(`id, nom, telephone, email, notes, ${COLONNES_IMPORT}`);
    if (lue.error && absentEnBase(lue.error)) lue = await fiche("id, nom, telephone, email, notes");
    const client = lue.data as unknown as FicheClient | null;
    if (!client) return NextResponse.json({ client: null });
    const { data: passees } = await supabaseAdmin.from("reservations").select("jour, statut").eq("client_id", client.id).order("jour", { ascending: false }).limit(500);
    const venues = (passees ?? []).filter((r) => VENUS.includes(r.statut as StatutResa));
    const importees = Math.max(0, Number(client.visites_importees) || 0);
    return NextResponse.json({
      client: {
        id: client.id, nom: client.nom, telephone: client.telephone, email: client.email, notes: client.notes,
        // Venues du cahier et réservations comptées par l'ancien outil, ensemble
        visites: venues.length + importees, visites_importees: importees, derniere: (venues[0]?.jour as string | undefined) ?? null,
        absences: (passees ?? []).filter((r) => r.statut === "no_show").length,
        prenom: client.prenom ?? null, absence_importee: client.absence_importee === true, bloque: client.bloque === true,
        etiquettes: Array.isArray(client.etiquettes) ? client.etiquettes : [], langue: client.langue ?? null,
        optin_email: client.optin_email === true, optin_email_le: client.optin_email_le ?? null,
      },
    });
  }

  const du = q.get("du"), au = q.get("au") ?? du;
  // Un mois au plus par lecture : l'écran en demande sept jours
  if (!estJour(du) || !estJour(au) || au < du || au > decalerJour(du, 31)) return NextResponse.json({ error: "Période requise : du et au (AAAA-MM-JJ)." }, { status: 400 });
  let lu;
  try {
    lu = await Promise.all([
      supabaseAdmin.from("reservations").select(COLONNES).eq("etablissement_id", a.etabId).gte("jour", du).lte("jour", au).order("jour").order("heure").limit(5000),
      // Avec les prévisions de la période : le jardin peut fermer un service où la pluie est annoncée (voir jardinDu)
      lireReglagesAvecMeteo(a.etabId, du, au).then(async (reglages) => ({ reglages, places: await lireCapacites(a.etabId, reglages) })),
      lireEquipe(a.etabId).catch(() => [] as string[]),
      // Le plan est accessoire : illisible, le cahier s'ouvre quand même, sans permettre de le réenregistrer
      lirePlanEtab(a.etabId).catch(() => null),
      // Le journal est accessoire lui aussi : illisible, chaque réservation porte une liste vide
      lireJournalPeriode(a.etabId, du, au),
    ]);
  } catch {
    // Réglages ou places illisibles : mieux vaut une erreur que des valeurs de départ prises pour les vraies
    return NextResponse.json({ error: "Les réglages du cahier n'ont pas pu être lus. Réessayez." }, { status: 500 });
  }
  const [{ data, error }, { places, reglages }, equipe, planLu, journal] = lu;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({
    reservations: (data ?? []).map((r) => ({ ...heureCourte(r), journal: journal.get(r.id as string) ?? [] })),
    // Vrai si les e-mails peuvent porter le lien de suivi (adresse publique de l'appli réglée) ; le rappel en a besoin
    lienSuivi: origineSuivi() != null,
    capacites: places, reglages, equipe, plan: planLu?.plan ?? null, planDispose: !!planLu?.enregistre, planVersion: planLu?.version ?? null, planIllisible: !planLu, modifiable: a.manager,
  });
}

export async function POST(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  const corps = (await req.json().catch(() => null)) as (SaisieResa & Record<string, unknown>) | null;
  if (!corps) return NextResponse.json({ error: "Saisie illisible." }, { status: 400 });
  const v = validerSaisie(corps, true);
  if ("erreur" in v) return NextResponse.json({ error: v.erreur }, { status: 400 });
  let reglages;
  try { reglages = await lireReglagesEtab(a.etabId); } catch { return NextResponse.json({ error: "Les réglages du cahier n'ont pas pu être lus. Réessayez." }, { status: 500 }); }
  const manque = champManquant(v.valeurs, reglages.obligatoires, estPassage(v.valeurs.origine, v.valeurs.statut));
  if (manque) return NextResponse.json({ error: manque }, { status: 400 });
  const ligne: Record<string, unknown> = { ...v.valeurs, etablissement_id: a.etabId, created_by: a.userId, updated_by: a.userId };
  if (typeof ligne.telephone === "string") {
    const clientId = await rattacherClient(a.etabId, ligne.telephone, ligne.nom as string, (ligne.email as string | null | undefined) ?? null, noteClientDe(corps));
    if (clientId) ligne.client_id = clientId;
  }
  // Le jeton du lien de suivi, sauf pour un client de passage. Tant que la colonne n'existe pas en base (migration
  // « reservations_suivi » non appliquée), la réservation s'enregistre sans lui.
  const passage = estPassage(v.valeurs.origine, v.valeurs.statut);
  let { data, error } = await supabaseAdmin.from("reservations").insert(passage ? ligne : { ...ligne, jeton: nouveauJeton() }).select(COLONNES).single();
  if (error && !passage && absentEnBase(error)) ({ data, error } = await supabaseAdmin.from("reservations").insert(ligne).select(COLONNES).single());
  if (error || !data) return NextResponse.json({ error: error?.message ?? "La réservation n'a pas pu être enregistrée." }, { status: 500 });
  const courriel = await confirmerParCourriel(a.etabId, { emails: reglages.enLigne.emails, telephone: reglages.telephoneRestaurant }, data as LigneEcrite, null, corps.sans_courriel === true);
  return NextResponse.json({ reservation: { ...heureCourte(data), journal: await lireJournalDe(a.etabId, data.id as string) }, courriel });
}

export async function PATCH(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  const corps = (await req.json().catch(() => null)) as (SaisieResa & Record<string, unknown>) | null;
  const id = typeof corps?.id === "string" ? corps.id : "";
  if (!corps || !UUID.test(id)) return NextResponse.json({ error: "Réservation introuvable." }, { status: 400 });
  const v = validerSaisie(corps, false);
  if ("erreur" in v) return NextResponse.json({ error: v.erreur }, { status: 400 });
  const { data: avant } = await supabaseAdmin.from("reservations").select("id, nom, prenom, pris_par, telephone, email, origine, statut, client_id, jour").eq("id", id).eq("etablissement_id", a.etabId).maybeSingle();
  if (!avant) return NextResponse.json({ error: "Réservation introuvable." }, { status: 404 });
  // Un champ obligatoire ne se vide pas par une modification ; ce qui n'est pas touché n'est pas contrôlé
  // Un client de passage qui devient une réservation (origine changée) doit alors fournir tout ce qui est exigé
  const devientResa = avant.origine === "sur_place" && v.valeurs.origine !== undefined && v.valeurs.origine !== "sur_place";
  if (devientResa || ["prenom", "telephone", "email", "pris_par"].some((c) => c in v.valeurs && v.valeurs[c] == null)) {
    let reglages;
    try { reglages = await lireReglagesEtab(a.etabId); } catch { return NextResponse.json({ error: "Les réglages du cahier n'ont pas pu être lus. Réessayez." }, { status: 500 }); }
    const manque = devientResa
      ? champManquant({ ...avant, ...v.valeurs }, reglages.obligatoires, false)
      : champManquant(v.valeurs, reglages.obligatoires, estPassage(v.valeurs.origine ?? avant.origine, avant.statut), true);
    if (manque) return NextResponse.json({ error: manque }, { status: 400 });
  }

  const maj: Record<string, unknown> = { ...v.valeurs, updated_by: a.userId, updated_at: new Date().toISOString() };
  // Numéro, nom ou note du client touchés : la fiche client suit (ou se détache si le numéro est retiré)
  const note = noteClientDe(corps);
  // Une demande venue du site n'a pas de fiche tant que l'équipe ne l'a pas reprise : elle la reçoit quand un employé
  // change son état (confirmation, arrivée), pas quand il l'annule. Une fiche qui existerait déjà n'est pas modifiée.
  const reprise = avant.origine === "en_ligne" && !avant.client_id && !!avant.telephone && typeof maj.statut === "string" && !["annulee", "no_show"].includes(maj.statut);
  // Ce que la modification entraîne pour le suivi par le client (adresse changée, date changée, annulation reprise)
  const suite = suiteModification({ statut: avant.statut as string, jour: avant.jour as string, email: avant.email as string | null }, v.valeurs);
  const voulu = typeof v.valeurs.statut === "string";
  if (suite.statut) maj.statut = suite.statut;
  // L'adresse change : le lien déjà envoyé à l'ancienne ne doit plus rien ouvrir. Pas de jeton pour un client de passage.
  if (suite.nouveauJeton && !estPassage((v.valeurs.origine as string | undefined) ?? (avant.origine as string), (maj.statut as string | undefined) ?? (avant.statut as string))) maj.jeton = nouveauJeton();
  // L'état que le cahier affichait au moment du geste : s'il n'est plus celui de la base (le client vient d'annuler
  // depuis son lien, le rappel vient de partir), le geste est refusé et le cahier relit, au lieu d'écraser
  const statutAvant = typeof corps.statut_avant === "string" && (STATUTS as string[]).includes(corps.statut_avant) ? corps.statut_avant : null;
  const conflit = async () => {
    const { data: relue } = await supabaseAdmin.from("reservations").select(COLONNES).eq("id", id).eq("etablissement_id", a.etabId).maybeSingle();
    if (!relue) return NextResponse.json({ error: "Réservation introuvable." }, { status: 404 });
    return NextResponse.json({ error: "Cette réservation vient de changer. Vérifiez son nouvel état.", reservation: { ...heureCourte(relue), journal: await lireJournalDe(a.etabId, id) } }, { status: 409 });
  };
  if (voulu && statutAvant && avant.statut !== statutAvant) return conflit();
  if ("telephone" in maj || "nom" in maj || "email" in maj || note !== undefined) {
    const telephone = ("telephone" in maj ? maj.telephone : avant.telephone) as string | null;
    const nom = ((maj.nom as string | undefined) ?? avant.nom) as string;
    const email = ("email" in maj ? maj.email : avant.email) as string | null;
    if (!telephone) maj.client_id = null;
    else {
      const clientId = await rattacherClient(a.etabId, telephone, nom, email, note);
      if (clientId) maj.client_id = clientId;
    }
  }
  else if (reprise) {
    const clientId = (await clientConnu(a.etabId, avant.telephone as string)) ?? (await rattacherClient(a.etabId, avant.telephone as string, avant.nom as string, (avant.email as string | null) ?? null, undefined));
    if (clientId) maj.client_id = clientId;
  }
  // Le passage d'« en attente » à « confirmée » écrit au client : il ne s'écrit que si la ligne est encore en attente.
  // Deux appuis, ou deux postes, au même instant : un seul des deux passe ici, donc un seul e-mail part.
  const confirme = avant.statut === "en_attente" && maj.statut === "confirmee";
  // L'état ne s'écrit que si la ligne porte encore celui qu'on attend : celui que le cahier affichait, sinon celui
  // qu'on vient de lire quand un e-mail en dépend ou quand c'est le serveur qui change l'état (date déplacée)
  const garde: string | null = voulu ? (statutAvant ?? (confirme ? "en_attente" : null)) : (suite.statut ? (avant.statut as string) : null);
  const ecrire = async (valeurs: Record<string, unknown>, etatAttendu: string | null) => {
    const tenter = (m: Record<string, unknown>) => {
      const q = supabaseAdmin.from("reservations").update(m).eq("id", id).eq("etablissement_id", a.etabId);
      return (etatAttendu ? q.eq("statut", etatAttendu) : q).select(COLONNES).maybeSingle();
    };
    const r = await tenter(valeurs);
    // Colonne du jeton pas encore en base (migration « reservations_suivi » non appliquée) : la modification s'écrit sans lui
    if (r.error && "jeton" in valeurs && absentEnBase(r.error)) return tenter(Object.fromEntries(Object.entries(valeurs).filter(([c]) => c !== "jeton")));
    return r;
  };
  let gagne = true;
  let { data, error } = await ecrire(maj, garde);
  if (!error && !data && garde) {
    // Un autre geste a changé l'état entre la lecture et l'écriture
    if (voulu && statutAvant) return conflit();
    // Sans l'état affiché (ancien écran) : le reste de la modification s'écrit, mais ni l'état ni l'e-mail
    gagne = false;
    ({ data, error } = await ecrire(Object.fromEntries(Object.entries(maj).filter(([c]) => c !== "statut")), null));
  }
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Réservation introuvable." }, { status: 404 });
  // Le journal suit : le rappel d'une ancienne date, ou l'annulation du client que l'équipe vient de reprendre
  for (const type of suite.retirer) {
    if (type === "annulation_client" && (!gagne || (data as LigneEcrite).statut === "annulee")) continue;
    await retirerDuJournal(id, type);
  }
  // Les réglages ne sont relus que dans ce cas
  let courriel: IssueCourriel | "aucun" = "aucun";
  if (confirme && gagne && (data as LigneEcrite).statut === "confirmee") {
    const regles = await lireReglagesEtab(a.etabId).then((r) => ({ emails: r.enLigne.emails, telephone: r.telephoneRestaurant }), () => null);
    const sansCourriel = corps.sans_courriel === true;
    // Réglages illisibles : on n'écrit pas au client sans savoir si la maison le veut, et l'équipe l'apprend, seulement
    // si un e-mail était dû (même règle que l'envoi, le réglage supposé actif)
    courriel = regles == null
      ? (aConfirmer(true, data as LigneEcrite, avant.statut as string, sansCourriel) ? "non_envoye" : "aucun")
      : await confirmerParCourriel(a.etabId, regles, data as LigneEcrite, avant.statut as string, sansCourriel);
  }
  return NextResponse.json({ reservation: { ...heureCourte(data), journal: await lireJournalDe(a.etabId, id) }, courriel });
}

export async function DELETE(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Réservation introuvable." }, { status: 400 });
  const { error } = await supabaseAdmin.from("reservations").delete().eq("id", id).eq("etablissement_id", a.etabId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
