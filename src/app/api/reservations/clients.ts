import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { ecritureCahier, type FicheDuCahier } from "@/lib/reservationsImport";
import { VENUS, type StatutResa } from "@/lib/reservations";
import { ID_VIP, etiquettesDe, etiquettesMasquees, etiquettesVisibles, type CatalogueEtiquettes, type EtiquetteTeintee } from "@/lib/reservationsEtiquettes";
import { lirePlatsHabituels, lireTablesPreferees, marquerPlats, tablesHorsPlan, type PlatHabituelLu } from "@/lib/reservationsPreferences";
import { ecritureFicheClient, type FicheClientEnBase } from "@/lib/reservationsEchanges";
import type { AccordsPrise } from "@/lib/reservationsPrise";
import { venuesDuClient } from "@/lib/reservationsNiveaux";
import { frequenceClient, moisAvant, type CleFrequence } from "@/lib/reservationsFrequence";
import { absenceDe, absenceEnCours, type Absence } from "@/lib/reservationsAbsence";
import { maintenantParis } from "@/lib/reservationsPublic";
import { absentEnBase } from "./courriel";
import { lirePlanEtab } from "./acces";
import { lireCarteEtab } from "./carte";

/** Ce que l'import du fichier clients a ajouté à la fiche, lu pour le cahier seulement (jamais pour la page publique) */
export const COLONNES_FICHE = "id, nom, telephone, email, notes";
export const COLONNES_IMPORT = "prenom, civilite, visites_importees, importe_le, absence_importee, bloque, etiquettes, langue, optin_email, optin_email_le, optin_sms, optin_sms_le";
/** Les préférences du client (migration « reservation_clients_preferences ») : lues en plus quand la base les porte */
export const COLONNES_PREFERENCES = "tables_preferees, plats_habituels";
export const MIGRATION_PREFERENCES_ABSENTE = "Les tables préférées et les plats habituels ne peuvent pas encore être enregistrés : une mise à jour de la base de données (« reservation_clients_preferences ») n'est pas appliquée. Le reste de la fiche s'enregistre normalement.";
/** Qui lit la fiche : un équipier ne reçoit jamais une étiquette d'une catégorie réservée ni une étiquette hors catalogue */
export type VueFiche = { manager: boolean; catalogue: CatalogueEtiquettes };
/** Les dernières réservations montrées sur la fiche d'un client */
export const DERNIERES_RESERVATIONS = 50;
type Passee = { jour: string; heure: string; couverts: number; statut: string; zone: string | null; table_label: string | null; pris_par: string | null; origine: string | null; created_at: string | null };
type Brute = {
  id: string; nom: string; telephone: string; email: string | null; notes: string | null;
  prenom?: string | null; civilite?: string | null; visites_importees?: number | null; importe_le?: string | null; absence_importee?: boolean | null; bloque?: boolean | null;
  etiquettes?: string[] | null; langue?: string | null; optin_email?: boolean | null; optin_email_le?: string | null; optin_sms?: boolean | null; optin_sms_le?: string | null;
  tables_preferees?: unknown; plats_habituels?: unknown;
};
export type FicheClientLue = {
  id: string; nom: string; telephone: string; email: string | null; notes: string | null;
  /** Venues du cahier et réservations comptées par l'ancien outil, ensemble */
  visites: number; visites_importees: number; derniere: string | null; absences: number;
  /** Son tag de fréquence (reservationsFrequence.ts) ; null : pas encore calculable */
  frequence: CleFrequence | null;
  /** Son dernier no-show du cahier, tant qu'il n'est pas revenu */
  absence: Absence | null;
  /** Réservations annulées, comptées dans le cahier seulement (l'ancien outil n'en a rien transmis) */
  annulations: number;
  prenom: string | null; civilite: string | null; absence_importee: boolean; bloque: boolean; etiquettes: string[]; langue: string | null;
  optin_email: boolean; optin_email_le: string | null;
  /** L'accord pour les SMS d'information et sa date : noté sur la fiche, aucun envoi de SMS ne s'appuie dessus aujourd'hui */
  optin_sms: boolean; optin_sms_le: string | null;
  /** Vrai : la fiche porte des étiquettes que cette personne n'a pas le droit de lire (sans dire lesquelles, ni combien) */
  etiquettes_masquees: boolean;
  /** Faux tant que la base ne porte pas les colonnes de l'import : prénom, étiquettes, « bloqué » et accord ne s'y écrivent pas encore */
  complete: boolean;
  /** Ses tables préférées, dans l'ordre (noms de tables du plan, 6 au plus) */
  tables_preferees: string[];
  /** Celles de ses tables préférées qui ne sont plus dans le plan (retirées ou renommées depuis) ; vide si le plan n'a pas pu être lu */
  tables_hors_plan: string[];
  /** Ses plats habituels (12 au plus), chacun marqué « plus à la carte » s'il n'y est plus */
  plats_habituels: PlatHabituelLu[];
  /** Faux : la carte n'a pas pu être lue, aucun plat n'est marqué « plus à la carte » sans qu'on le sache */
  carte_lue: boolean;
  /** Faux tant que la base ne porte pas les deux colonnes des préférences : elles ne s'y écrivent pas encore (409) */
  preferences: boolean;
  /** Ses réservations du cahier, de la plus récente à la plus ancienne (50 au plus) */
  reservations: Passee[];
  /** Combien le cahier en porte pour lui, celles qui ne sont pas montrées comprises */
  reservations_total: number;
};

/**
 * La fiche d'un client de l'établissement, par son numéro ou son identifiant : ce que le cahier en montre. null s'il
 * n'a pas de fiche ; « panne » si la base n'a pas répondu. Tant que la migration « reservation_clients_import » n'est
 * pas appliquée, la fiche se lit sans ses colonnes (`complete` à faux) ; tant que « reservation_clients_preferences »
 * ne l'est pas, sans tables préférées ni plats habituels (`preferences` à faux).
 * `vue` : les étiquettes sont filtrées ICI selon le rôle (etiquettesVisibles), pour toutes les routes qui rendent une fiche.
 */
export async function lireFicheClient(etabId: string, par: { telephone: string } | { id: string }, vue: VueFiche): Promise<FicheClientLue | null | "panne"> {
  const lire = (colonnes: string) => {
    const q = supabaseAdmin.from("reservation_clients").select(colonnes).eq("etablissement_id", etabId);
    return ("id" in par ? q.eq("id", par.id) : q.eq("telephone", par.telephone)).maybeSingle();
  };
  let complete = true, preferences = true;
  let lue = await lire(`${COLONNES_FICHE}, ${COLONNES_IMPORT}, ${COLONNES_PREFERENCES}`);
  if (lue.error && absentEnBase(lue.error)) { preferences = false; lue = await lire(`${COLONNES_FICHE}, ${COLONNES_IMPORT}`); }
  if (lue.error && absentEnBase(lue.error)) { complete = false; lue = await lire(COLONNES_FICHE); }
  if (lue.error) return "panne";
  const client = lue.data as unknown as Brute | null;
  if (!client) return null;
  const { data: passees, error: erreurPassees, count } = await supabaseAdmin.from("reservations").select("jour, heure, couverts, statut, zone, table_label, pris_par, origine, created_at", { count: "exact" }).eq("etablissement_id", etabId).eq("client_id", client.id)
    .order("jour", { ascending: false }).order("heure", { ascending: false }).limit(500);
  // Réservations illisibles : plutôt pas de fiche que « 0 venue, 0 annulation »
  if (erreurPassees) return "panne";
  const toutes = (passees ?? []) as Passee[];
  const venues = toutes.filter((r) => VENUS.includes(r.statut as StatutResa));
  const importees = Math.max(0, Number(client.visites_importees) || 0);
  // Les préférences : le plan et la carte ne sont relus que si la fiche en porte
  const tables = lireTablesPreferees(client.tables_preferees), plats = lirePlatsHabituels(client.plats_habituels);
  const [horsPlan, carte] = await Promise.all([
    tables.length > 0 ? lirePlanEtab(etabId).then((p) => tablesHorsPlan(tables, p.plan), () => [] as string[]) : [],
    plats.length > 0 ? lireCarteEtab(etabId).catch(() => null) : [],
  ]);
  return {
    id: client.id, nom: client.nom, telephone: client.telephone, email: client.email, notes: client.notes,
    visites: venues.length + importees, visites_importees: importees, derniere: venues[0]?.jour ?? null,
    frequence: frequenceClient({ jours: venues.map((r) => r.jour), importees, importeLe: client.importe_le, aujourdhui: maintenantParis(new Date()).jour }),
    absence: absenceDe(toutes, maintenantParis(new Date()).jour), absences: toutes.filter((r) => r.statut === "no_show").length, annulations: toutes.filter((r) => r.statut === "annulee").length,
    prenom: client.prenom ?? null, civilite: client.civilite ?? null, absence_importee: client.absence_importee === true, bloque: client.bloque === true,
    etiquettes: etiquettesVisibles(vue.catalogue, client.etiquettes, vue.manager), etiquettes_masquees: etiquettesMasquees(vue.catalogue, client.etiquettes, vue.manager), langue: client.langue ?? null,
    optin_email: client.optin_email === true, optin_email_le: client.optin_email_le ?? null,
    optin_sms: client.optin_sms === true, optin_sms_le: client.optin_sms_le ?? null, complete,
    tables_preferees: tables, tables_hors_plan: horsPlan,
    plats_habituels: carte ? marquerPlats(plats, carte) : plats.map((p) => ({ ...p, plusALaCarte: false })), carte_lue: carte != null, preferences,
    reservations: toutes.slice(0, DERNIERES_RESERVATIONS).map((r) => ({
      jour: r.jour, heure: String(r.heure).slice(0, 5), couverts: Number(r.couverts) || 0, statut: r.statut,
      zone: r.zone ?? null, table_label: r.table_label ?? null, pris_par: r.pris_par ?? null, origine: r.origine ?? null, created_at: r.created_at ?? null,
    })),
    reservations_total: Math.max(count ?? 0, toutes.length),
  };
}

export type ClientsPeriode = {
  /** Toutes les venues de chaque client (cahier et avant le cahier), pour son niveau d'habitué */
  venues: Record<string, number>;
  /** Ses venues d'avant la période (cahier et avant le cahier), pour reconnaître un nouveau client ; null : pas lues */
  avant: Record<string, number> | null;
  /** Son tag de fréquence, à la date d'aujourd'hui ; absent quand il n'est pas encore calculable */
  frequences: Record<string, CleFrequence>;
  /** Son dernier no-show, tant qu'il n'est pas revenu */
  absences: Record<string, Absence>;
  /** Ses étiquettes VIP, celles que cette personne a le droit de voir */
  vip: Record<string, EtiquetteTeintee[]>;
  /** Nom, prénom et civilité de chaque fiche qui porte un prénom, pour le montrer sur une réservation qui n'en a pas */
  fiches: Record<string, { nom: string | null; prenom: string; civilite: string | null }>;
};
/**
 * Ce que la liste du jour dit des clients qui ont une réservation sur la période. Une seule lecture, bornée à 1 000
 * clients : les comptes se font dans la base. Illisible : rien, la liste s'affiche sans niveau, sans VIP, sans prénom des fiches et sans compte de
 * nouveaux clients (jamais « 0 nouveau » faute d'avoir lu). `vue` : null si le catalogue des étiquettes est illisible,
 * aucune étiquette ne part alors.
 */
export async function lireClientsPeriode(etabId: string, du: string, au: string, vue: VueFiche | null): Promise<ClientsPeriode> {
  const aujourdhui = maintenantParis(new Date()).jour, unAn = moisAvant(aujourdhui, 12);
  const { data, error } = await supabaseAdmin.from("reservation_clients")
    .select("id, nom, prenom, civilite, visites_importees, importe_le, etiquettes, periode:reservations!inner(id), venues:reservations(count), avant:reservations(count), annee:reservations(jour), anciennes:reservations(count), absences:reservations(jour, heure), dernieres:reservations(jour, heure)").eq("etablissement_id", etabId)
    .gte("periode.jour", du).lte("periode.jour", au).in("venues.statut", VENUS).in("avant.statut", VENUS).lt("avant.jour", du)
    .in("annee.statut", VENUS).gt("annee.jour", unAn).lt("annee.jour", aujourdhui).in("anciennes.statut", VENUS).lte("anciennes.jour", unAn)
    .eq("absences.statut", "no_show").lte("absences.jour", aujourdhui).order("jour", { referencedTable: "absences", ascending: false }).order("heure", { referencedTable: "absences", ascending: false }).limit(1, { referencedTable: "absences" })
    .in("dernieres.statut", VENUS).order("jour", { referencedTable: "dernieres", ascending: false }).order("heure", { referencedTable: "dernieres", ascending: false }).limit(1, { referencedTable: "dernieres" }).limit(1000);
  if (error) { console.error("[reservations] clients de la période :", error.code ?? "erreur"); return { venues: {}, avant: null, frequences: {}, absences: {}, vip: {}, fiches: {} }; }
  const clients = (data ?? []) as unknown as { id: string; nom: string | null; prenom: string | null; civilite: string | null; visites_importees: number | null; importe_le: string | null; etiquettes: unknown[] | null; venues: { count: number }[]; avant: { count: number }[]; absences: Absence[] | null; dernieres: Absence[] | null; annee: { jour: string }[] | null; anciennes: { count: number }[] | null }[];
  const vip = (e: unknown[] | null) => (vue ? etiquettesDe(vue.catalogue, etiquettesVisibles(vue.catalogue, e, vue.manager), [ID_VIP]) : []);
  return {
    venues: Object.fromEntries(clients.map((c) => [c.id, venuesDuClient(c.venues[0]?.count ?? 0, c.visites_importees)])),
    avant: Object.fromEntries(clients.map((c) => [c.id, venuesDuClient(c.avant[0]?.count ?? 0, c.visites_importees)])),
    frequences: Object.fromEntries(clients.flatMap((c) => {
      const f = frequenceClient({ jours: (c.annee ?? []).map((r) => r.jour), avant: (c.anciennes?.[0]?.count ?? 0) > 0, importees: c.visites_importees, importeLe: c.importe_le, aujourdhui });
      return f ? [[c.id, f] as const] : [];
    })),
    absences: Object.fromEntries(clients.flatMap((c) => { const x = absenceEnCours(c.absences ?? [], c.dernieres ?? [], aujourdhui); return x ? [[c.id, x] as const] : []; })),
    vip: Object.fromEntries(clients.map((c) => [c.id, vip(c.etiquettes)] as const).filter(([, v]) => v.length > 0)),
    fiches: Object.fromEntries(clients.flatMap((c) => (c.prenom?.trim() ? [[c.id, { nom: c.nom, prenom: c.prenom.trim(), civilite: c.civilite ?? null }]] : []))),
  };
}

/**
 * Écrit sur la fiche du client les accords que l'équipe vient de toucher en prenant la réservation (jamais sur la
 * réservation). Mêmes règles que la fiche client (ecritureFicheClient) : Oui note la date du jour, sauf s'il l'avait déjà
 * donné pour cette adresse ; Non retire. `email` : l'adresse de la réservation, celle pour laquelle l'accord est donné.
 * Rend null quand c'est écrit, sinon la phrase à montrer : la réservation, elle, est enregistrée.
 */
export async function noterAccords(etabId: string, clientId: string | null, accords: AccordsPrise, email: string | null): Promise<string | null> {
  const RATE = "L'accord du client n'a pas pu être noté. Notez-le sur sa fiche.";
  if (!clientId) return RATE;
  const { data, error } = await supabaseAdmin.from("reservation_clients").select("nom, email, notes, optin_email, optin_email_le, optin_sms, optin_sms_le, source").eq("id", clientId).eq("etablissement_id", etabId).maybeSingle();
  if (error || !data) return RATE;
  const e = ecritureFicheClient(data as unknown as FicheClientEnBase, { ...(accords.email === true && email ? { email } : {}), ...(accords.email !== undefined ? { optin_email: accords.email } : {}), ...(accords.sms !== undefined ? { optin_sms: accords.sms } : {}) }, new Date().toISOString());
  if ("erreur" in e) return e.erreur;
  if (Object.keys(e.maj).length === 0) return null;
  const { data: ecrit, error: e2 } = await supabaseAdmin.from("reservation_clients").update(e.maj).eq("id", clientId).eq("etablissement_id", etabId).select("id").maybeSingle();
  if (e2 || !ecrit) { console.error("[reservations] accords non notés :", e2?.code ?? ""); return RATE; }
  return null;
}

/**
 * Le client de ce numéro : créé s'il est nouveau, complété sinon (e-mail, note). Le nom d'une fiche existante
 * n'est pas touché : une réservation prise pour quelqu'un d'autre avec le même numéro ne renomme pas l'habitué.
 * Seule exception : une fiche reprise de l'ancien outil sans aucun nom reçoit celui de la réservation.
 * Quand l'adresse e-mail change, l'accord pour les e-mails d'information tombe ; une fiche importée que le cahier
 * corrige perd sa marque d'import, pour qu'un nouvel import ne réécrive pas la correction (règle : ecritureCahier).
 * Renvoie son identifiant, ou null si la base n'a pas répondu (la réservation garde alors son rattachement).
 * Réservé au cahier, donc à un employé connecté : la réservation en ligne passe par clientConnu, qui n'écrit rien.
 */
export async function rattacherClient(etabId: string, telephone: string, nom: string, email: string | null, noteClient: string | null | undefined): Promise<string | null> {
  const lire = (colonnes: string) => supabaseAdmin.from("reservation_clients").select(colonnes).eq("etablissement_id", etabId).eq("telephone", telephone).maybeSingle();
  // Avec les colonnes de l'import si elles existent ; tant que la migration n'est pas appliquée, la fiche se lit et s'écrit comme avant
  let colonnesImport = true;
  let lue = await lire("id, nom, email, notes, source, optin_email");
  if (lue.error) { colonnesImport = false; lue = await lire("id, nom, email, notes"); }
  const connu = lue.data as unknown as ({ id: string } & FicheDuCahier) | null;
  if (connu) {
    const maj = ecritureCahier(connu, { nom, email, noteClient }, new Date().toISOString(), colonnesImport);
    await supabaseAdmin.from("reservation_clients").update(maj).eq("id", connu.id);
    return connu.id;
  }
  const { data: cree } = await supabaseAdmin.from("reservation_clients")
    .insert({ etablissement_id: etabId, nom, telephone, email, notes: noteClient ?? null }).select("id").maybeSingle();
  if (cree?.id) return cree.id as string;
  // Deux postes ont créé le même numéro en même temps : la fiche existe, on la reprend
  const { data: relu } = await supabaseAdmin.from("reservation_clients").select("id").eq("etablissement_id", etabId).eq("telephone", telephone).maybeSingle();
  return (relu?.id as string | undefined) ?? null;
}

/**
 * Pour une demande venue du site, d'une personne que personne n'a vérifiée : la fiche qui porte déjà ce numéro,
 * s'il y en a une, pour que l'équipe reconnaisse un habitué dans le cahier. Rien n'est écrit : ni fiche créée au nom
 * choisi par un inconnu, ni e-mail posé sur la fiche d'un autre. Nom, numéro et e-mail restent sur la réservation ;
 * la fiche se crée quand un employé reprend la demande dans le cahier.
 */
export async function clientConnu(etabId: string, telephone: string): Promise<string | null> {
  const { data } = await supabaseAdmin.from("reservation_clients").select("id").eq("etablissement_id", etabId).eq("telephone", telephone).maybeSingle();
  return (data?.id as string | undefined) ?? null;
}
