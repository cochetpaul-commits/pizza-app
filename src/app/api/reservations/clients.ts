import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { ecritureCahier, type FicheDuCahier } from "@/lib/reservationsImport";
import { VENUS, type StatutResa } from "@/lib/reservations";
import { absentEnBase } from "./courriel";

/** Ce que l'import du fichier clients a ajouté à la fiche, lu pour le cahier seulement (jamais pour la page publique) */
export const COLONNES_FICHE = "id, nom, telephone, email, notes";
export const COLONNES_IMPORT = "prenom, civilite, visites_importees, absence_importee, bloque, etiquettes, langue, optin_email, optin_email_le, optin_sms, optin_sms_le";
/** Les dernières réservations montrées sur la fiche d'un client */
export const DERNIERES_RESERVATIONS = 10;
type Brute = {
  id: string; nom: string; telephone: string; email: string | null; notes: string | null;
  prenom?: string | null; civilite?: string | null; visites_importees?: number | null; absence_importee?: boolean | null; bloque?: boolean | null;
  etiquettes?: string[] | null; langue?: string | null; optin_email?: boolean | null; optin_email_le?: string | null; optin_sms?: boolean | null; optin_sms_le?: string | null;
};
export type FicheClientLue = {
  id: string; nom: string; telephone: string; email: string | null; notes: string | null;
  /** Venues du cahier et réservations comptées par l'ancien outil, ensemble */
  visites: number; visites_importees: number; derniere: string | null; absences: number;
  prenom: string | null; civilite: string | null; absence_importee: boolean; bloque: boolean; etiquettes: string[]; langue: string | null;
  optin_email: boolean; optin_email_le: string | null;
  /** L'accord pour les SMS d'information et sa date : noté sur la fiche, aucun envoi de SMS ne s'appuie dessus aujourd'hui */
  optin_sms: boolean; optin_sms_le: string | null;
  /** Faux tant que la base ne porte pas les colonnes de l'import : prénom, étiquettes, « bloqué » et accord ne s'y écrivent pas encore */
  complete: boolean;
  /** Les dernières réservations du client, de la plus récente à la plus ancienne (10 au plus) */
  reservations: { jour: string; heure: string; couverts: number; statut: string }[];
};

/**
 * La fiche d'un client de l'établissement, par son numéro ou son identifiant : ce que le cahier en montre. null s'il
 * n'a pas de fiche ; « panne » si la base n'a pas répondu. Tant que la migration « reservation_clients_import » n'est
 * pas appliquée, la fiche se lit sans ses colonnes (`complete` à faux).
 */
export async function lireFicheClient(etabId: string, par: { telephone: string } | { id: string }): Promise<FicheClientLue | null | "panne"> {
  const lire = (colonnes: string) => {
    const q = supabaseAdmin.from("reservation_clients").select(colonnes).eq("etablissement_id", etabId);
    return ("id" in par ? q.eq("id", par.id) : q.eq("telephone", par.telephone)).maybeSingle();
  };
  let complete = true;
  let lue = await lire(`${COLONNES_FICHE}, ${COLONNES_IMPORT}`);
  if (lue.error && absentEnBase(lue.error)) { complete = false; lue = await lire(COLONNES_FICHE); }
  if (lue.error) return "panne";
  const client = lue.data as unknown as Brute | null;
  if (!client) return null;
  const { data: passees } = await supabaseAdmin.from("reservations").select("jour, heure, couverts, statut").eq("etablissement_id", etabId).eq("client_id", client.id)
    .order("jour", { ascending: false }).order("heure", { ascending: false }).limit(500);
  const toutes = (passees ?? []) as { jour: string; heure: string; couverts: number; statut: string }[];
  const venues = toutes.filter((r) => VENUS.includes(r.statut as StatutResa));
  const importees = Math.max(0, Number(client.visites_importees) || 0);
  return {
    id: client.id, nom: client.nom, telephone: client.telephone, email: client.email, notes: client.notes,
    visites: venues.length + importees, visites_importees: importees, derniere: venues[0]?.jour ?? null,
    absences: toutes.filter((r) => r.statut === "no_show").length,
    prenom: client.prenom ?? null, civilite: client.civilite ?? null, absence_importee: client.absence_importee === true, bloque: client.bloque === true,
    etiquettes: Array.isArray(client.etiquettes) ? client.etiquettes : [], langue: client.langue ?? null,
    optin_email: client.optin_email === true, optin_email_le: client.optin_email_le ?? null,
    optin_sms: client.optin_sms === true, optin_sms_le: client.optin_sms_le ?? null, complete,
    reservations: toutes.slice(0, DERNIERES_RESERVATIONS).map((r) => ({ jour: r.jour, heure: String(r.heure).slice(0, 5), couverts: Number(r.couverts) || 0, statut: r.statut })),
  };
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
