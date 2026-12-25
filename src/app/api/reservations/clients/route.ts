import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { normaliserTelephone } from "@/lib/reservations";
import { ecritureFicheClient, etiquettesUtilisees, validerFicheClient, type FicheClientEnBase, type PreferencesResolues } from "@/lib/reservationsEchanges";
import { ERREUR_ETIQUETTES_CHANGEES, catalogueVisible, etiquettesEquipier, etiquettesOntChange, etiquettesVisibles, type CatalogueEtiquettes } from "@/lib/reservationsEtiquettes";
import { BORNES } from "@/lib/reservationsImport";
import { composerPlats, lirePlatsHabituels, validerTablesPreferees } from "@/lib/reservationsPreferences";
import { ligneCreation, validerCreationClient } from "@/lib/reservationsFichier";
import { accesReservations, lirePlanEtab, lireReglagesEtab } from "../acces";
import { lireCarteEtab } from "../carte";
import { absentEnBase } from "../courriel";
import { effacerClient } from "../conservation";
import { maintenantParis } from "@/lib/reservationsPublic";
import { COLONNES_PREFERENCES, MIGRATION_PREFERENCES_ABSENTE, lireFicheClient } from "../clients";
import { lireCatalogueEtab } from "../etiquettes";
import { UUID } from "../lignes";

export const runtime = "nodejs";

/**
 * La fiche client du cahier, modifiable (25/12/2026). Réservée à qui a le cahier (accesReservations) et bornée à
 * l'établissement en cours : une fiche d'un autre établissement répond 404.
 * GET ?telephone=… ou ?id=… : { client, etiquettes, catalogueEtiquettes, salles, niveaux, droits }.
 *   `niveaux` : les niveaux d'habitués réglés ; vide tant que rien n'est réglé (ou s'ils n'ont pas pu être lus).
 *   `salles` : les tables du plan rangées par salle (nom, places), pour choisir les tables préférées ; null si le plan
 *   n'a pas pu être lu.
 *   `client` : la fiche (nom, prénom, civilité, e-mail, note, étiquettes, bloqué, accords pour les e-mails et les SMS
 *   d'information et leur date, tables préférées, plats habituels) et, en lecture seule, venues (cahier et avant le
 *   cahier), dernière visite, « déjà pas venu », annulations, réservations non honorées, et ses réservations du cahier
 *   (50 au plus : jour, heure, couverts, état, zone, table, prise le, par qui, origine). null s'il n'a pas de fiche.
 *   `catalogueEtiquettes` : le catalogue des étiquettes que cette personne voit (catégories, couleur, étiquettes).
 *   `etiquettes` : celles déjà utilisées dans le fichier de l'établissement, en ordre alphabétique.
 *   ÉTIQUETTES ET RÔLE (26/12/2026) : un équipier ne reçoit JAMAIS une étiquette d'une catégorie réservée, ni une
 *   étiquette hors catalogue : ni dans `client.etiquettes`, ni dans `etiquettes`, ni dans `catalogueEtiquettes`.
 *   `client.etiquettes_masquees` dit seulement qu'il en existe, pour que l'écran n'affirme pas « aucune ».
 *   `droits.reserve` : vrai pour un manager ou la direction (bloquer, débloquer, toutes les étiquettes, étiquette libre).
 *   `droits.effacer` : vrai pour la direction seulement (effacer la fiche à la demande du client, voir DELETE).
 *   `droits.etiquettes` : vrai pour tous ; un équipier ne pose et ne retire que des étiquettes de `catalogueEtiquettes`.
 * PATCH { id, nom?, prenom?, civilite?, email?, notes?, langue?, etiquettes?, etiquettes_depart?, bloque?, optin_email?, optin_sms?, tables_preferees?, plats_habituels? } :
 *   seuls les champs envoyés sont contrôlés (validerFicheClient) et écrits (ecritureFicheClient). Le numéro de téléphone ne se change pas ici.
 *   `bloque` : managers et direction seulement (403 sinon). Poser l'accord à Oui exige une adresse et
 *   note la date ; changer l'adresse fait tomber l'accord ; une fiche importée que l'on change perd sa marque d'import.
 *   `optin_sms` (accord pour les SMS d'information) : Oui note la date, Non l'efface.
 *   `etiquettes` : la liste entière que la personne voit. Manager ou direction : écrite telle quelle (une étiquette
 *   libre, hors catalogue, reste acceptée). Équipier : chacune doit être dans une catégorie ouverte du catalogue (403
 *   sinon), et ce que la fiche porte et qu'il ne voit pas est gardé (etiquettesEquipier) : il n'efface rien de réservé.
 *   `etiquettes_depart` : la liste reçue à l'ouverture de la fiche. Si elle n'est plus celle de la base (autre poste, ou
 *   catalogue changé), 409 et rien n'est écrit ; de même si la fiche change entre la lecture et l'écriture.
 *   `tables_preferees` : noms de tables, dans l'ordre de préférence, 6 au plus, chacune dans le plan de l'établissement.
 *   `plats_habituels` : [{ id, note? }], 12 au plus ; `id` vient de GET /api/reservations/carte. Le nom et le type sont
 *   pris côté serveur dans la carte (instantané), jamais dans ce que l'écran envoie ; un plat déjà sur la fiche se garde
 *   même s'il a quitté la carte. Ces deux champs répondent 409 tant que la migration « reservation_clients_preferences »
 *   n'est pas appliquée, sans rien écrire ; sans eux, la fiche s'enregistre comme avant.
 *   200 { client } : la fiche relue.
 * POST { nom, telephone, prenom?, civilite?, email?, notes?, etiquettes?, langue?, optin_email?, optin_sms? } : crée une fiche
 *   hors réservation (23/12/2026, page /reservations/clients). Managers et direction seulement (403 sinon). Chaque champ
 *   est contrôlé (validerCreationClient) ; le numéro est ramené à sa seule écriture. Les accords notent leur date.
 *   201 { client } : la fiche créée, relue.
 *   409 { error, existant: { id, telephone, nom, prenom } } : ce numéro a déjà une fiche dans l'établissement ; rien
 *   n'est écrit, l'écran propose d'ouvrir la fiche existante.
 * 400 saisie refusée (message à montrer tel quel) ; 403 champ réservé ; 404 fiche introuvable ; 409 la base ne porte pas
 * encore ces colonnes (migration « reservation_clients_import » non appliquée), ou les étiquettes ont changé entre-temps ; 500 base muette.
 */
const non = (error: string, status: number) => NextResponse.json({ error }, { status });
const CATALOGUE_ILLISIBLE = "Les étiquettes n'ont pas pu être lues. Réessayez.";

/**
 * Les étiquettes déjà portées par les fiches de l'établissement, pour ce que cette personne a le droit de voir ; liste
 * vide si la lecture échoue (elles ne sont qu'une aide à la saisie).
 */
async function lireEtiquettes(etabId: string, catalogue: CatalogueEtiquettes, manager: boolean): Promise<string[]> {
  const listes: unknown[][] = [];
  try {
    for (let page = 0; page < 20; page++) {
      const { data, error } = await supabaseAdmin.from("reservation_clients").select("id, etiquettes").eq("etablissement_id", etabId).neq("etiquettes", "{}").order("id").range(page * 1000, page * 1000 + 999);
      if (error) return [];
      for (const l of data ?? []) if (Array.isArray(l.etiquettes)) listes.push(etiquettesVisibles(catalogue, l.etiquettes as unknown[], manager));
      if ((data ?? []).length < 1000) break;
    }
  } catch { return []; }
  return etiquettesUtilisees(listes);
}

export async function GET(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  const q = req.nextUrl.searchParams, id = q.get("id"), telephone = normaliserTelephone(q.get("telephone") ?? "");
  if (id != null && !UUID.test(id)) return non("Fiche introuvable.", 400);
  // Sans catalogue lu, on ne sait pas ce qu'un équipier a le droit de voir : rien n'est rendu
  const catalogue = await lireCatalogueEtab(a.etabId).then((c) => c.catalogue, () => null);
  if (!catalogue) return non(CATALOGUE_ILLISIBLE, 500);
  const communs = { catalogueEtiquettes: catalogueVisible(catalogue, a.manager), droits: { reserve: a.manager, etiquettes: true, effacer: a.direction } };
  if (id == null && !telephone) return NextResponse.json({ client: null, etiquettes: [], niveaux: [], ...communs });
  const [client, etiquettes, niveaux, salles] = await Promise.all([lireFicheClient(a.etabId, id != null ? { id } : { telephone: telephone as string }, { manager: a.manager, catalogue }), lireEtiquettes(a.etabId, catalogue, a.manager),
    lireReglagesEtab(a.etabId).then((r) => r.habitues, () => []),
    lirePlanEtab(a.etabId).then(({ plan }) => plan.salles.filter((s) => s.tables.length > 0).map((s) => ({ nom: s.nom, tables: s.tables.map((t) => ({ nom: t.nom, places: t.max })) })), () => null)]);
  if (client === "panne") return non("La fiche du client n'a pas pu être lue. Réessayez.", 500);
  return NextResponse.json({ client, etiquettes, salles, niveaux, ...communs });
}

export async function PATCH(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  const corps = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof corps?.id === "string" ? corps.id : "";
  if (!corps || !UUID.test(id)) return non("Fiche introuvable.", 400);
  const { id: _id, ...saisie } = corps;
  void _id;
  const v = validerFicheClient(saisie, { manager: a.manager, etiquettesParCatalogue: true });
  if ("erreur" in v) return non(v.erreur, v.interdit ? 403 : 400);
  const catalogue = await lireCatalogueEtab(a.etabId).then((c) => c.catalogue, () => null);
  if (!catalogue) return non(CATALOGUE_ILLISIBLE, 500);

  const COLONNES_ECRITURE = "id, nom, prenom, civilite, email, langue, notes, etiquettes, bloque, optin_email, optin_email_le, optin_sms, optin_sms_le, source, updated_at";
  const avecPreferences = v.valeurs.tables_preferees !== undefined || v.valeurs.plats_habituels !== undefined;
  const { data: enBase, error } = await supabaseAdmin.from("reservation_clients").select(avecPreferences ? `${COLONNES_ECRITURE}, ${COLONNES_PREFERENCES}` : COLONNES_ECRITURE).eq("id", id).eq("etablissement_id", a.etabId).maybeSingle();
  if (error && absentEnBase(error)) {
    // Les préférences seules manquent-elles ? On le dit avec leur nom, sinon c'est la migration de l'import
    const sans = avecPreferences ? await supabaseAdmin.from("reservation_clients").select(COLONNES_ECRITURE).eq("id", id).eq("etablissement_id", a.etabId).maybeSingle() : null;
    return non(sans && !sans.error ? MIGRATION_PREFERENCES_ABSENTE : "La fiche client ne peut pas encore être modifiée ici : une mise à jour de la base de données (« reservation_clients_import ») n'est pas appliquée.", 409);
  }
  if (error) return non("La fiche du client n'a pas pu être lue. Réessayez.", 500);
  if (!enBase) return non("Fiche introuvable.", 404);
  const fiche = enBase as unknown as FicheClientEnBase & { updated_at?: string | null };

  // La liste envoyée remplace celle de la fiche : si elle a changé depuis l'ouverture, on refuse plutôt que d'effacer
  if (v.valeurs.etiquettes_depart !== undefined && etiquettesOntChange(v.valeurs.etiquettes_depart, etiquettesVisibles(catalogue, fiche.etiquettes, a.manager))) return non(ERREUR_ETIQUETTES_CHANGEES, 409);

  // Un équipier ne pose que des étiquettes des catégories ouvertes, et n'efface pas celles qu'il ne voit pas
  const valeurs = { ...v.valeurs };
  if (valeurs.etiquettes !== undefined && !a.manager) {
    const e = etiquettesEquipier(catalogue, fiche.etiquettes, valeurs.etiquettes, BORNES.etiquettes);
    if ("erreur" in e) return non(e.erreur, e.interdit ? 403 : 400);
    valeurs.etiquettes = e.etiquettes;
  }
  // Les préférences : tables vérifiées contre le plan de l'établissement, plats composés avec la carte actuelle
  const preferences: PreferencesResolues = {};
  if (valeurs.tables_preferees !== undefined) {
    const plan = await lirePlanEtab(a.etabId).then((p) => p.plan, () => null);
    if (!plan) return non("Le plan de salle n'a pas pu être lu : les tables préférées ne sont pas enregistrées. Réessayez.", 500);
    const t = validerTablesPreferees(valeurs.tables_preferees, plan);
    if ("erreur" in t) return non(t.erreur, 400);
    preferences.tables_preferees = t.tables;
  }
  if (valeurs.plats_habituels !== undefined) {
    const carte = await lireCarteEtab(a.etabId).catch(() => null);
    if (!carte) return non("La carte n'a pas pu être lue : les plats habituels ne sont pas enregistrés. Réessayez.", 500);
    const p = composerPlats(valeurs.plats_habituels, lirePlatsHabituels(fiche.plats_habituels), carte);
    if ("erreur" in p) return non(p.erreur, 400);
    preferences.plats_habituels = p.plats;
  }

  const ecriture = ecritureFicheClient(fiche, valeurs, new Date().toISOString(), preferences);
  if ("erreur" in ecriture) return non(ecriture.erreur, 400);
  if (Object.keys(ecriture.maj).length > 0) {
    const q = supabaseAdmin.from("reservation_clients").update(ecriture.maj).eq("id", id).eq("etablissement_id", a.etabId);
    const gardee = ecriture.maj.etiquettes !== undefined;
    const { data: ecrit, error: e2 } = await (!gardee ? q : fiche.updated_at ? q.eq("updated_at", fiche.updated_at) : q.is("updated_at", null)).select("id").maybeSingle();
    if (e2) { console.error("[reservations] fiche client non écrite :", e2.code ?? ""); return non("La fiche n'a pas pu être enregistrée. Réessayez.", 500); }
    if (!ecrit) return gardee ? non("La fiche a changé sur un autre poste pendant l'enregistrement : fermez-la et rouvrez-la.", 409) : non("Fiche introuvable.", 404);
  }
  const client = await lireFicheClient(a.etabId, { id }, { manager: a.manager, catalogue });
  if (client === "panne" || !client) return non("La fiche est enregistrée, mais n'a pas pu être relue. Fermez et rouvrez-la.", 500);
  return NextResponse.json({ client });
}

const PAS_PRETE = "Une fiche ne peut pas encore être créée ici : une mise à jour de la base de données (« reservation_clients_import ») n'est pas appliquée.";

export async function POST(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.manager) return non("Créer une fiche dans le fichier clients est réservé aux managers et à la direction.", 403);
  const corps = (await req.json().catch(() => null)) as unknown;
  const v = validerCreationClient(corps, { manager: a.manager });
  if ("erreur" in v) return non(v.erreur, v.interdit ? 403 : 400);

  // Le cahier n'est tenu qu'à Bello Mio (même règle que l'import) : aucune fiche ne se crée dans le fichier d'un autre restaurant
  const { data: etab, error: erreurEtab } = await supabaseAdmin.from("etablissements").select("slug").eq("id", a.etabId).maybeSingle();
  if (erreurEtab || !etab) return non("La fiche n'a pas pu être créée. Réessayez.", 500);
  if (String(etab.slug ?? "").includes("piccola")) return non("Le cahier de réservations n'est pas ouvert pour cet établissement : aucune fiche n'est créée.", 403);

  /** Ce numéro a déjà sa fiche : on ne crée pas de doublon, on la désigne */
  const dejaLa = async () => {
    const { data, error } = await supabaseAdmin.from("reservation_clients").select("id, telephone, nom, prenom").eq("etablissement_id", a.etabId).eq("telephone", v.valeurs.telephone).maybeSingle();
    return { existant: data as { id: string; telephone: string; nom: string | null; prenom: string | null } | null, error };
  };
  const refus = (existant: { id: string; telephone: string; nom: string | null; prenom: string | null }) =>
    NextResponse.json({ error: "Ce numéro a déjà une fiche dans le fichier clients.", existant: { id: existant.id, telephone: existant.telephone, nom: existant.nom ?? "", prenom: existant.prenom ?? null } }, { status: 409 });

  const avant = await dejaLa();
  if (avant.error) return absentEnBase(avant.error) ? non(PAS_PRETE, 409) : non("Le fichier clients n'a pas pu être lu. Réessayez.", 500);
  if (avant.existant) return refus(avant.existant);

  const { data: cree, error } = await supabaseAdmin.from("reservation_clients").insert(ligneCreation(v.valeurs, a.etabId, new Date().toISOString())).select("id").maybeSingle();
  if (error || !cree?.id) {
    // Un autre poste vient de créer ce numéro : la clé unique a refusé, la fiche existe
    if (error?.code === "23505") { const apres = await dejaLa(); if (apres.existant) return refus(apres.existant); }
    if (error && absentEnBase(error)) return non(PAS_PRETE, 409);
    console.error("[reservations] fiche client non créée :", error?.code ?? "");
    return non("La fiche n'a pas pu être créée. Réessayez.", 500);
  }
  // Création réservée aux managers et à la direction : ils voient toutes les étiquettes
  const catalogue = await lireCatalogueEtab(a.etabId).then((c) => c.catalogue, () => null);
  const client = catalogue ? await lireFicheClient(a.etabId, { id: cree.id as string }, { manager: true, catalogue }) : "panne";
  if (client === "panne" || !client) return non("La fiche est créée, mais n'a pas pu être relue. Cherchez le client dans la liste.", 500);
  return NextResponse.json({ client }, { status: 201 });
}

/**
 * DELETE ?id=… : un client demande l'effacement de ses données (25/12/2026). Direction seulement. Sa fiche et ses appels
 * notés sont effacés, toutes ses réservations perdent nom, numéro, adresse et notes (la ligne reste, pour les
 * statistiques). 409 s'il a une réservation aujourd'hui ou à venir. Ne se défait pas, sauf par une sauvegarde.
 */
export async function DELETE(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.direction) return non("Effacer un client est réservé à la direction.", 403);
  const id = req.nextUrl.searchParams.get("id");
  if (!id || !UUID.test(id)) return non("Fiche introuvable.", 400);
  const fait = await effacerClient(a.etabId, id, maintenantParis(new Date()).jour);
  return "erreur" in fait ? non(fait.erreur, fait.status) : NextResponse.json(fait);
}
