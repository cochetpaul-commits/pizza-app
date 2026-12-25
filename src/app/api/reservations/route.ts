import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { STATUTS, sousOption, champManquant, suiteModification, estPassage, decalerJour, estJour, normaliserTelephone, validerSaisie, type Reservation, type SaisieResa, type StatutResa, type ZoneResa } from "@/lib/reservations";
import { accesReservations as acces, lireCapacites, lirePlanEtab, lireReglagesAvecMeteo, lireReglagesEtab } from "./acces";
import { doitConfirmer, lienSuivi, maintenantParis, prenomPourCourriel } from "@/lib/reservationsPublic";
import { clientConnu, lireClientsPeriode, lireFicheClient, noterAccords, rattacherClient } from "./clients";
import { absentEnBase, envoyerConfirmation, jetonDe, nouveauJeton, origineSuivi, retirerDuJournal, type IssueCourriel } from "./courriel";
import { lireJournalDe, lireJournalPeriode } from "./journal";
import { lireAssisesEtab, noterAssise } from "./assises";
import { CLES_PROPOSITION, COLONNES_ENRICHIES, MIGRATION_ENRICHIE_ABSENTE, UUID, avecProposition, pourCahier, vueReservations, type VueResa } from "./lignes";
import { PROPOSITION_VIDE, propositionCaduque } from "@/lib/reservationsEchanges";
import { ERREUR_ETIQUETTES_CHANGEES, catalogueVisible, etiquettesEquipier, etiquettesOntChange, etiquettesVisibles, familleClients, familleReservations } from "@/lib/reservationsEtiquettes";
import { MAX_ETIQUETTES_RESA, validerAccords, validerEnrichie } from "@/lib/reservationsPrise";
import { aTable } from "@/lib/reservationsAssises";
import { occupeUneTable } from "@/lib/reservationsPlacement";
import { lireCatalogueEtab } from "./etiquettes";
import { lireDemandeAuto, placerAuto, refusTropPetit, seulSurLeJour } from "./placement";

export const runtime = "nodejs";

/**
 * Cahier de réservations (23/12/2026). Les tables n'ont aucune règle de lecture côté navigateur
 * (données personnelles des clients) : tout passe ici, avec l'autorisation « Cahier de réservations ».
 * GET ?du=AAAA-MM-JJ&au=AAAA-MM-JJ : les réservations de la période, les places et les réglages de l'établissement.
 *   Chaque réservation porte son `journal` (e-mails envoyés, gestes du client : type, issue, cree_le), vide s'il est illisible.
 * GET ?telephone=… : le client connu sous ce numéro, ses venues (celles du cahier et celles reprises de l'ancien outil,
 *   `visites_importees`), sa dernière visite, et ce que l'import a repris : prénom, étiquettes, bloqué, déjà pas venu,
 *   langue, accord pour les e-mails d'information (lecture partagée avec /api/reservations/clients : lireFicheClient),
 *   ses tables préférées et ses plats habituels. Les étiquettes sont filtrées selon le rôle (un équipier ne reçoit pas
 *   celles d'une catégorie réservée) ; `catalogueEtiquettes` : le catalogue que cette personne voit, pour les couleurs.
 * GET ?client=<identifiant> : la même réponse, pour un client déjà désigné (son numéro ne passe pas dans l'adresse).
 * Chaque réservation porte aussi, quand la base les a, le nouvel horaire proposé au client (proposition_jour,
 *   proposition_heure, proposition_le) ; une modification du jour, de l'heure, de l'adresse ou un état qui n'est plus
 *   « attendu » vide cette proposition (propositionCaduque).
 * POST { jour, heure, couverts, nom, … } : nouvelle réservation. PATCH { id, … } : modification ou statut.
 * E-mail de confirmation (réglage « Envoyer un e-mail de confirmation au client ») : il part après l'écriture quand
 * `doitConfirmer` le dit, et la réponse porte courriel: "envoye" | "non_envoye" | "aucun". `sans_courriel: true` dans le
 * corps l'évite pour cette écriture (rien n'en est gardé). « aucun » aussi quand cet e-mail est déjà parti pour cette
 * réservation (le journal n'en laisse partir qu'un). L'e-mail porte le lien de suivi du client quand l'adresse publique
 * de l'appli est réglée. Chaque réservation créée ici reçoit un jeton de suivi, sauf un client de passage ; le jeton
 * n'est JAMAIS rendu au navigateur (il n'est pas dans COLONNES).
 * PRISE ENRICHIE (27/12/2026), migration « reservations_etiquettes_couleur_option » :
 *   `etiquettes` (10 au plus), `couleur` (palette) et `option_jusqu_au` (limite d'une réservation sous option) se lisent
 *   quand la base les porte (`enrichie` dans la réponse du GET) ; avant, un envoi qui les contient répond 409 et rien n'est
 *   écrit. Un équipier ne reçoit, ne pose et ne retire que des étiquettes d'une catégorie ouverte ; ce qu'il ne voit pas
 *   est gardé. `etiquettes_depart` : la liste reçue à l'ouverture ; si elle a changé, 409.
 *   Sous option, aucun e-mail de confirmation. Lever l'option (option_jusqu_au: null) n'écrit au client que si l'envoi
 *   porte `avec_courriel: true`, jamais d'office.
 * `accords: { email?, sms? }` : les cases que l'équipe a touchées à la prise. Écrits avec leur date sur la FICHE du client
 *   (noterAccords), jamais sur la réservation ; 400 sans numéro. La réponse porte `accords` : null si c'est noté, sinon la
 *   phrase à montrer (la réservation est enregistrée quand même). Ne dépend d'aucune migration nouvelle.
 * TABLES (24/12/2026) : `attribution_auto: true` à la création dit que la table vient de l'attribution automatique, avec
 *   `zone_voulue` (la zone demandée par l'équipe) et `table_depart` (la table touchée sur le plan). Le serveur la garde si
 *   elle est encore libre, sinon en reprend une autre par la même règle, sous le bail de la journée ; la réponse porte
 *   `attribution: { table_label, zone }` (null si la table a été choisie à la main). Des tables choisies à la main trop
 *   petites sont refusées (400) sauf `placer_quand_meme: true`, à la création et quand une modification change les
 *   couverts ou la table ; un changement d'état ou de note n'est jamais refusé pour cela.
 * Le GET porte aussi, pour la liste du jour : `venues`, `avant`, `vip` et `fiches` (nom et prénom) par client (lireClientsPeriode).
 * Les champs obligatoires (réglages) sont exigés ici aussi, pas seulement à l'écran.
 * DELETE ?id=… : suppression définitive (erreur de saisie), managers et direction seulement ; 403 sinon. Une annulation se
 *   note par le statut, qui garde la trace.
 */

/**
 * Les prénoms de l'équipe en poste, pour désigner qui prend la réservation. Deux mêmes prénoms : l'initiale du nom
 * les départage. Liste vide si la lecture échoue : l'écran laisse alors saisir le prénom à la main.
 */
async function lireEquipe(etabId: string): Promise<string[]> {
  if (!UUID.test(etabId)) return [];
  const { data } = await supabaseAdmin.from("employes").select("prenom, nom, custom_permissions").eq("actif", true)
    .or(`etablissement_id.eq.${etabId},etablissements_ids.cs.{${etabId}}`).limit(500);
  // « Prend les réservations » se décoche sur la fiche employé : ce n'est pas un droit, seulement la liste de « Prise par »
  const prend = (p: unknown) => (p as Record<string, unknown> | null)?.["salle.prise_reservations"] !== false;
  const gens = (data ?? []).filter((e) => prend(e.custom_permissions)).map((e) => ({ prenom: String(e.prenom ?? "").trim(), nom: String(e.nom ?? "").trim() })).filter((e) => e.prenom);
  const compte = new Map<string, number>();
  for (const e of gens) compte.set(e.prenom.toLowerCase(), (compte.get(e.prenom.toLowerCase()) ?? 0) + 1);
  const court = (e: { prenom: string; nom: string }) => ((compte.get(e.prenom.toLowerCase()) ?? 0) > 1 && e.nom ? `${e.prenom} ${e.nom[0].toUpperCase()}.` : e.prenom);
  // Même prénom et même initiale : le nom entier
  const courts = gens.map(court);
  const noms = gens.map((e, i) => (courts.indexOf(courts[i]) !== courts.lastIndexOf(courts[i]) && e.nom ? `${e.prenom} ${e.nom}` : courts[i]));
  return [...new Set(noms)].sort((a, b) => a.localeCompare(b, "fr"));
}

/** Une ligne rendue par la base, telle que le cahier la reçoit (heures en HH:MM) */
const heureCourte = (r: unknown, vue: VueResa): Record<string, unknown> => pourCahier(r as Record<string, unknown>, vue);
const refus = (error: string, status: number) => NextResponse.json({ error }, { status });
const CATALOGUE_ILLISIBLE = "Les étiquettes n'ont pas pu être lues : rien n'est enregistré. Réessayez.";

/** Les étiquettes à écrire selon le rôle : telles quelles pour un manager ; pour un équipier, seulement des catégories ouvertes, le reste gardé */
function etiquettesAEcrire(vue: VueResa, enBase: unknown, voulues: string[], depart: string[] | undefined): { etiquettes: string[] } | { refus: NextResponse } {
  const actuelles = Array.isArray(enBase) ? enBase : [];
  if (!vue.manager && !vue.catalogue) return { refus: refus(CATALOGUE_ILLISIBLE, 500) };
  const catalogue = vue.catalogue ?? { categories: [] };
  if (depart && etiquettesOntChange(depart, etiquettesVisibles(catalogue, actuelles, vue.manager))) return { refus: refus(ERREUR_ETIQUETTES_CHANGEES, 409) };
  if (vue.manager) return { etiquettes: voulues };
  const e = etiquettesEquipier(catalogue, actuelles, voulues, MAX_ETIQUETTES_RESA);
  return "erreur" in e ? { refus: refus(e.erreur, e.interdit ? 403 : 400) } : e;
}

const noteClientDe = (corps: Record<string, unknown>): string | null | undefined => {
  if (!("note_client" in corps)) return undefined;
  const s = typeof corps.note_client === "string" ? corps.note_client.trim().slice(0, 500) : "";
  return s || null;
};

/** La règle `doitConfirmer` pour une ligne du cahier, à l'heure qu'il est à Paris */
const aConfirmer = (emailsActifs: boolean, r: LigneEcrite, statutAvant: string | null, sansCourriel: boolean): boolean =>
  doitConfirmer({ emailsActifs, email: r.email, origine: r.origine, statutAvant, statutApres: r.statut, jour: r.jour, heure: r.heure, maintenant: maintenantParis(new Date()), sansCourriel, option: r.option_jusqu_au });

type LigneAvant = { couverts: number; table_label: string | null; id: string; nom: string; prenom: string | null; pris_par: string | null; telephone: string | null; email: string | null; origine: string | null; statut: string; client_id: string | null; jour: string; heure: string; updated_at: string | null; etiquettes?: unknown; option_jusqu_au?: string | null };
type LigneEcrite = { id: string; jour: string; heure: string; couverts: number; prenom: string | null; email: string | null; origine: string | null; statut: string; jardin_souhaite: boolean | null; client_id?: string | null; option_jusqu_au?: string | null };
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

  const brut = q.get("telephone"), id = q.get("client");
  if (brut != null || id != null) {
    const telephone = normaliserTelephone(brut);
    const par = id != null ? (UUID.test(id) ? { id } : null) : telephone ? { telephone } : null;
    if (!par) return NextResponse.json({ client: null });
    // La fiche, ses venues et ses dernières réservations : la même lecture que la fiche client du cahier (clients.ts)
    // Les étiquettes d'une catégorie réservée ne partent jamais vers un équipier : sans catalogue lu, pas de fiche
    const catalogue = await lireCatalogueEtab(a.etabId).then((c) => c.catalogue, () => null);
    if (!catalogue) return NextResponse.json({ client: null });
    const lue = await lireFicheClient(a.etabId, par, { manager: a.manager, catalogue });
    return NextResponse.json({ client: lue === "panne" ? null : lue, catalogueEtiquettes: catalogueVisible(catalogue, a.manager) });
  }

  const du = q.get("du"), au = q.get("au") ?? du;
  // Un mois au plus par lecture : l'écran en demande sept jours
  if (!estJour(du) || !estJour(au) || au < du || au > decalerJour(du, 31)) return NextResponse.json({ error: "Période requise : du et au (AAAA-MM-JJ)." }, { status: 400 });
  let lu;
  try {
    lu = await Promise.all([
      avecProposition((colonnes) => supabaseAdmin.from("reservations").select(colonnes).eq("etablissement_id", a.etabId).gte("jour", du).lte("jour", au).order("jour").order("heure").limit(5000)),
      // Avec les prévisions de la période : le jardin peut fermer un service où la pluie est annoncée (voir jardinDu)
      lireReglagesAvecMeteo(a.etabId, du, au).then(async (reglages) => ({ reglages, places: await lireCapacites(a.etabId, reglages) })),
      lireEquipe(a.etabId).catch(() => [] as string[]),
      // Le plan est accessoire : illisible, le cahier s'ouvre quand même, sans permettre de le réenregistrer
      lirePlanEtab(a.etabId).catch(() => null),
      // Le journal est accessoire lui aussi : illisible, chaque réservation porte une liste vide
      lireJournalPeriode(a.etabId, du, au),
      lireAssisesEtab(a.etabId),
    ]);
  } catch {
    // Réglages ou places illisibles : mieux vaut une erreur que des valeurs de départ prises pour les vraies
    return NextResponse.json({ error: "Les réglages du cahier n'ont pas pu être lus. Réessayez." }, { status: 500 });
  }
  const [{ data, error, enrichie }, { places, reglages }, equipe, planLu, journal, assises] = lu;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // Les étiquettes, celles des clients (VIP) et celles des réservations : catalogue illisible, un équipier n'en reçoit aucune
  const catalogue = await lireCatalogueEtab(a.etabId).then((c) => c.catalogue, () => null);
  const vue: VueResa = { manager: a.manager, catalogue: catalogue && familleReservations(catalogue) };
  const { venues, avant, frequences, absences, vip, fiches } = await lireClientsPeriode(a.etabId, du, au, catalogue && { manager: a.manager, catalogue: familleClients(catalogue) });
  return NextResponse.json({
    venues, avant, frequences, absences, vip, fiches, enrichie, catalogueReservations: vue.catalogue && catalogueVisible(vue.catalogue, a.manager),
    reservations: ((data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({ ...heureCourte(r, vue), journal: journal.get(r.id as string) ?? [], assise_le: assises[r.id as string] ?? null })),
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
  const plus = validerEnrichie(corps), voulus = validerAccords(corps.accords);
  if ("erreur" in plus) return refus(plus.erreur, 400);
  if ("erreur" in voulus) return refus(voulus.erreur, 400);
  if (voulus.accords && !v.valeurs.telephone) return refus("L'accord du client se note sur sa fiche : il faut d'abord son numéro de téléphone.", 400);
  const vue = await vueReservations(a.etabId, a.manager);
  if (Object.keys(plus.valeurs).length > 0) {
    // Contrôlé avant toute écriture : ni réservation à moitié enregistrée, ni fiche client créée pour rien
    const { error } = await supabaseAdmin.from("reservations").select(COLONNES_ENRICHIES).limit(1);
    if (error) return absentEnBase(error) ? refus(MIGRATION_ENRICHIE_ABSENTE, 409) : refus("La base n'a pas répondu : rien n'est enregistré. Réessayez.", 500);
    if (plus.valeurs.etiquettes) { const e = etiquettesAEcrire(vue, [], plus.valeurs.etiquettes, undefined); if ("refus" in e) return e.refus; plus.valeurs.etiquettes = e.etiquettes; }
  }
  let reglages;
  try { reglages = await lireReglagesEtab(a.etabId); } catch { return NextResponse.json({ error: "Les réglages du cahier n'ont pas pu être lus. Réessayez." }, { status: 500 }); }
  const manque = champManquant(v.valeurs, reglages.obligatoires, estPassage(v.valeurs.origine, v.valeurs.statut));
  if (manque) return NextResponse.json({ error: manque }, { status: 400 });
  const auto = lireDemandeAuto(corps), aPlacer = occupeUneTable((v.valeurs.statut as StatutResa | undefined) ?? "confirmee");
  if (!auto && aPlacer && corps.placer_quand_meme !== true) {
    const petit = await refusTropPetit(a.etabId, v.valeurs.table_label, v.valeurs.couverts as number);
    if (petit) return refus(petit, 400);
  }
  const ligne: Record<string, unknown> = { ...v.valeurs, ...plus.valeurs, etablissement_id: a.etabId, created_by: a.userId, updated_by: a.userId };
  if (typeof ligne.telephone === "string") {
    const clientId = await rattacherClient(a.etabId, ligne.telephone, ligne.nom as string, (ligne.email as string | null | undefined) ?? null, noteClientDe(corps));
    if (clientId) ligne.client_id = clientId;
  }
  // Le jeton du lien de suivi, sauf pour un client de passage. Tant que la colonne n'existe pas en base (migration
  // « reservations_suivi » non appliquée), la réservation s'enregistre sans lui.
  const passage = estPassage(v.valeurs.origine, v.valeurs.statut);
  const inserer = (l: Record<string, unknown>) => avecProposition((colonnes) => supabaseAdmin.from("reservations").insert(l).select(colonnes).single());
  const ecrire = async () => {
    const r = await inserer(passage ? ligne : { ...ligne, jeton: nouveauJeton() });
    return r.error && !passage && absentEnBase(r.error) ? inserer(ligne) : r;
  };
  let attribution: { table_label: string | null; zone: ZoneResa | null } | null = null, ecriture;
  try {
    ecriture = !auto || !aPlacer ? await ecrire() : await seulSurLeJour(a.etabId, ligne.jour as string, async () => {
      const place = await placerAuto(a.etabId, reglages, ligne as Pick<Reservation, "jour" | "service" | "heure" | "couverts">,
        (ligne.table_label as string | null | undefined) ?? null, auto, (ligne.client_id as string | undefined) ?? null);
      attribution = { table_label: place.label, zone: place.zone };
      Object.assign(ligne, attribution);
      return ecrire();
    });
  } catch (e) {
    console.error("[reservations] attribution :", e);
    return refus("Les tables libres n'ont pas pu être vérifiées : rien n'est enregistré. Réessayez.", 500);
  }
  const { data, error } = ecriture;
  if (error || !data) return NextResponse.json({ error: error?.message ?? "La réservation n'a pas pu être enregistrée." }, { status: 500 });
  const ecrite = data as unknown as LigneEcrite;
  const courriel = await confirmerParCourriel(a.etabId, { emails: reglages.enLigne.emails, telephone: reglages.telephoneRestaurant }, ecrite, null, corps.sans_courriel === true);
  // Un client de passage est installé tout de suite : son temps à table part de là
  const assise_le = aTable(ecrite.statut as StatutResa) ? await noterAssise(a.etabId, a.userId, { id: ecrite.id, jour: ecrite.jour as string, statut: ecrite.statut as StatutResa, avant: null, reprise: false }) : null;
  const accords = voulus.accords ? await noterAccords(a.etabId, (ligne.client_id as string | undefined) ?? null, voulus.accords, ecrite.email) : null;
  return NextResponse.json({ reservation: { ...heureCourte(ecrite, vue), journal: await lireJournalDe(a.etabId, ecrite.id), assise_le }, courriel, accords, attribution });
}

export async function PATCH(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  const corps = (await req.json().catch(() => null)) as (SaisieResa & Record<string, unknown>) | null;
  const id = typeof corps?.id === "string" ? corps.id : "";
  if (!corps || !UUID.test(id)) return NextResponse.json({ error: "Réservation introuvable." }, { status: 400 });
  const v = validerSaisie(corps, false);
  if ("erreur" in v) return NextResponse.json({ error: v.erreur }, { status: 400 });
  const plus = validerEnrichie(corps), voulus = validerAccords(corps.accords);
  if ("erreur" in plus) return refus(plus.erreur, 400);
  if ("erreur" in voulus) return refus(voulus.erreur, 400);
  const A_LIRE = "id, nom, prenom, pris_par, telephone, email, origine, statut, client_id, jour, heure, couverts, table_label, updated_at";
  const lireAvant = (colonnes: string) => supabaseAdmin.from("reservations").select(colonnes).eq("id", id).eq("etablissement_id", a.etabId).maybeSingle();
  let lue = await lireAvant(`${A_LIRE}, ${COLONNES_ENRICHIES}`);
  if (lue.error && absentEnBase(lue.error)) {
    // La base ne porte pas encore ces colonnes : refusé avant toute écriture si l'envoi les contient, sinon comme avant
    if (Object.keys(plus.valeurs).length > 0) return refus(MIGRATION_ENRICHIE_ABSENTE, 409);
    lue = await lireAvant(A_LIRE);
  }
  const avant = lue.data as unknown as LigneAvant | null;
  if (!avant) return NextResponse.json({ error: "Réservation introuvable." }, { status: 404 });
  if (voulus.accords && !("telephone" in v.valeurs ? v.valeurs.telephone : avant.telephone)) return refus("L'accord du client se note sur sa fiche : il faut d'abord son numéro de téléphone.", 400);
  const vue = await vueReservations(a.etabId, a.manager);
  if (plus.valeurs.etiquettes) { const e = etiquettesAEcrire(vue, avant.etiquettes, plus.valeurs.etiquettes, plus.depart); if ("refus" in e) return e.refus; plus.valeurs.etiquettes = e.etiquettes; }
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

  // Les couverts ou la table changent : la réservation doit tenir sur ses tables, sauf « Placer quand même »
  const couverts = (v.valeurs.couverts as number | undefined) ?? avant.couverts, label = v.valeurs.table_label !== undefined ? (v.valeurs.table_label as string | null) : avant.table_label;
  if ((couverts !== avant.couverts || (label ?? "") !== (avant.table_label ?? "")) && corps.placer_quand_meme !== true && occupeUneTable((v.valeurs.statut ?? avant.statut) as StatutResa)) {
    const petit = await refusTropPetit(a.etabId, label, couverts);
    if (petit) return refus(petit, 400);
  }

  const maj: Record<string, unknown> = { ...v.valeurs, ...plus.valeurs, updated_by: a.userId, updated_at: new Date().toISOString() };
  // Numéro, nom ou note du client touchés : la fiche client suit (ou se détache si le numéro est retiré)
  const note = noteClientDe(corps);
  // Une demande venue du site n'a pas de fiche tant que l'équipe ne l'a pas reprise : elle la reçoit quand un employé
  // change son état (confirmation, arrivée), pas quand il l'annule. Une fiche qui existerait déjà n'est pas modifiée.
  const reprise = avant.origine === "en_ligne" && !avant.client_id && !!avant.telephone && typeof maj.statut === "string" && !["annulee", "no_show"].includes(maj.statut);
  // Ce que la modification entraîne pour le suivi par le client (adresse changée, date changée, annulation reprise)
  const suite = suiteModification({ statut: avant.statut as string, jour: avant.jour as string, email: avant.email as string | null }, v.valeurs);
  const voulu = typeof v.valeurs.statut === "string";
  if (suite.statut) maj.statut = suite.statut;
  // Le jour, l'heure ou l'adresse change, ou la réservation n'est plus attendue : le nouvel horaire proposé au client ne vaut plus
  if (propositionCaduque({ statut: avant.statut as string, jour: avant.jour as string, heure: avant.heure as string, email: avant.email as string | null }, v.valeurs)) Object.assign(maj, PROPOSITION_VIDE);
  // L'adresse change : le lien déjà envoyé à l'ancienne ne doit plus rien ouvrir. Pas de jeton pour un client de passage.
  if (suite.nouveauJeton && !estPassage((v.valeurs.origine as string | undefined) ?? (avant.origine as string), (maj.statut as string | undefined) ?? (avant.statut as string))) maj.jeton = nouveauJeton();
  // L'état que le cahier affichait au moment du geste : s'il n'est plus celui de la base (le client vient d'annuler
  // depuis son lien, le rappel vient de partir), le geste est refusé et le cahier relit, au lieu d'écraser
  const statutAvant = typeof corps.statut_avant === "string" && (STATUTS as string[]).includes(corps.statut_avant) ? corps.statut_avant : null;
  const conflit = async () => {
    const { data: relue } = await avecProposition((colonnes) => supabaseAdmin.from("reservations").select(colonnes).eq("id", id).eq("etablissement_id", a.etabId).maybeSingle());
    if (!relue) return NextResponse.json({ error: "Réservation introuvable." }, { status: 404 });
    return NextResponse.json({ error: "Cette réservation vient de changer. Vérifiez son nouvel état.", reservation: { ...heureCourte(relue, vue), journal: await lireJournalDe(a.etabId, id) } }, { status: 409 });
  };
  if (voulu && statutAvant && avant.statut !== statutAvant) return conflit();
  // Le numéro change et sa fiche n'a pas pu être trouvée ni créée : la réservation garde l'ancien client
  let rattachementRate = false;
  if ("telephone" in maj || "nom" in maj || "email" in maj || note !== undefined) {
    const telephone = ("telephone" in maj ? maj.telephone : avant.telephone) as string | null;
    const nom = ((maj.nom as string | undefined) ?? avant.nom) as string;
    const email = ("email" in maj ? maj.email : avant.email) as string | null;
    if (!telephone) maj.client_id = null;
    else {
      const clientId = await rattacherClient(a.etabId, telephone, nom, email, note);
      if (clientId) maj.client_id = clientId;
      else rattachementRate = telephone !== avant.telephone;
    }
  }
  else if (reprise) {
    const clientId = (await clientConnu(a.etabId, avant.telephone as string)) ?? (await rattacherClient(a.etabId, avant.telephone as string, avant.nom as string, (avant.email as string | null) ?? null, undefined));
    if (clientId) maj.client_id = clientId;
  }
  // Un accord s'écrit sur une fiche : une réservation qui n'en a pas encore y est rattachée
  if (voulus.accords && !(maj.client_id ?? avant.client_id)) {
    const clientId = await rattacherClient(a.etabId, ("telephone" in maj ? maj.telephone : avant.telephone) as string, (maj.nom as string | undefined) ?? avant.nom, ("email" in maj ? maj.email : avant.email) as string | null, undefined);
    if (clientId) maj.client_id = clientId;
  }
  // Le passage d'« en attente » à « confirmée » écrit au client : il ne s'écrit que si la ligne est encore en attente.
  // Deux appuis, ou deux postes, au même instant : un seul des deux passe ici, donc un seul e-mail part.
  const confirme = avant.statut === "en_attente" && maj.statut === "confirmee";
  // L'état ne s'écrit que si la ligne porte encore celui qu'on attend : celui que le cahier affichait, sinon celui
  // qu'on vient de lire quand un e-mail en dépend ou quand c'est le serveur qui change l'état (date déplacée)
  const garde: string | null = voulu ? (statutAvant ?? (confirme ? "en_attente" : null)) : (suite.statut ? (avant.statut as string) : null);
  const ecrire = async (valeurs: Record<string, unknown>, etatAttendu: string | null) => {
    const tenter = (m: Record<string, unknown>) => avecProposition((colonnes) => {
      let q = supabaseAdmin.from("reservations").update(m).eq("id", id).eq("etablissement_id", a.etabId);
      // La liste d'étiquettes remplace celle de la base : elle ne s'écrit que si personne n'a touché la réservation depuis la lecture
      if ("etiquettes" in m && avant.updated_at) q = q.eq("updated_at", avant.updated_at);
      return (etatAttendu ? q.eq("statut", etatAttendu) : q).select(colonnes).maybeSingle();
    });
    const sans = (m: Record<string, unknown>, cles: readonly string[]) => Object.fromEntries(Object.entries(m).filter(([c]) => !cles.includes(c)));
    let r = await tenter(valeurs);
    // Colonnes de la proposition pas encore en base (migration « reservations_messages » non appliquée) : il n'y a rien à vider
    if (r.error && CLES_PROPOSITION[0] in valeurs && absentEnBase(r.error)) { valeurs = sans(valeurs, CLES_PROPOSITION); r = await tenter(valeurs); }
    // Colonne du jeton pas encore en base (migration « reservations_suivi » non appliquée) : la modification s'écrit sans lui
    if (r.error && "jeton" in valeurs && absentEnBase(r.error)) return tenter(sans(valeurs, ["jeton"]));
    return r;
  };
  let gagne = true;
  let { data, error } = await ecrire(maj, garde);
  if (!error && !data && "etiquettes" in maj) return conflit();
  if (!error && !data && garde) {
    // Un autre geste a changé l'état entre la lecture et l'écriture
    if (voulu && statutAvant) return conflit();
    // Sans l'état affiché (ancien écran) : le reste de la modification s'écrit, mais ni l'état ni l'e-mail
    gagne = false;
    ({ data, error } = await ecrire(Object.fromEntries(Object.entries(maj).filter(([c]) => c !== "statut")), null));
  }
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Réservation introuvable." }, { status: 404 });
  const ecrite = data as unknown as LigneEcrite;
  // Le journal suit : le rappel d'une ancienne date, ou l'annulation du client que l'équipe vient de reprendre
  for (const type of suite.retirer) {
    if (type === "annulation_client" && (!gagne || ecrite.statut === "annulee")) continue;
    await retirerDuJournal(id, type);
  }
  // Mise sous option : une confirmation déjà partie ne vaut plus. Sans cela, lever l'option ne pourrait plus écrire au client.
  if (!sousOption(avant) && sousOption(ecrite)) await retirerDuJournal(id, "confirmation");
  // Les réglages ne sont relus que dans ce cas
  let courriel: IssueCourriel | "aucun" = "aucun";
  // Sous option jusqu'ici : la lever n'écrit au client que si l'équipe l'a demandé pour ce geste, jamais d'office
  const etaitOption = sousOption(avant), levee = etaitOption && gagne && !ecrite.option_jusqu_au && ecrite.statut === "confirmee";
  if (etaitOption ? levee && corps.avec_courriel === true : confirme && gagne && ecrite.statut === "confirmee") {
    const regles = await lireReglagesEtab(a.etabId).then((r) => ({ emails: r.enLigne.emails, telephone: r.telephoneRestaurant }), () => null);
    // L'option levée vaut une création confirmée : la règle est la même (adresse, date à venir, client de passage…)
    const sansCourriel = corps.sans_courriel === true, etatAvant = etaitOption ? null : avant.statut;
    // Réglages illisibles : on n'écrit pas au client sans savoir si la maison le veut, et l'équipe l'apprend, seulement
    // si un e-mail était dû (même règle que l'envoi, le réglage supposé actif)
    courriel = regles == null
      ? (aConfirmer(true, ecrite, etatAvant, sansCourriel) ? "non_envoye" : "aucun")
      : await confirmerParCourriel(a.etabId, regles, ecrite, etatAvant, sansCourriel);
  }
  // L'heure d'installation suit l'état ; sans changement d'état, l'écran garde celle qu'il a
  const assise = maj.statut !== undefined && gagne ? { assise_le: await noterAssise(a.etabId, a.userId, { id, jour: ecrite.jour as string, statut: ecrite.statut as StatutResa, avant: avant.statut as StatutResa, reprise: corps.reprise === true }) } : {};
  // Jamais d'accord écrit sur la fiche de l'ancien client
  const accords = voulus.accords ? await noterAccords(a.etabId, rattachementRate ? null : ecrite.client_id ?? null, voulus.accords, ecrite.email) : null;
  return NextResponse.json({ reservation: { ...heureCourte(ecrite, vue), journal: await lireJournalDe(a.etabId, id), ...assise }, courriel, accords });
}

export async function DELETE(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  if (!a.manager) return refus("Seuls un manager ou la direction peuvent supprimer une réservation. Passez-la en « Annulé » : la trace est gardée.", 403);
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Réservation introuvable." }, { status: 400 });
  const { error } = await supabaseAdmin.from("reservations").delete().eq("id", id).eq("etablissement_id", a.etabId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
