import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { compte, type StatutResa } from "@/lib/reservations";
import { IDENTITE_RETIREE, NOM_EFFACE, PURGE_MAX_PAR_NUIT, fichesAEffacer, informationComplete, type ComptePurge, type DonneesClients, type InformationPublique } from "@/lib/reservationsDonnees";
import { absentEnBase } from "./courriel";

/**
 * La durée de conservation des données des clients (25/12/2026), côté serveur.
 *  - Une réservation d'avant le jour limite perd son identité (nom, numéro, adresse, note, étiquettes, lien de suivi) ; la
 *    ligne reste, sans personne, pour les statistiques.
 *  - Une fiche client sans réservation depuis le jour limite, ni créée, modifiée ou importée depuis, est effacée.
 *  - À la demande d'un client : sa fiche est effacée et toutes ses réservations perdent leur identité.
 * Rien ici ne tourne sans l'accord de la direction : l'effacement automatique est éteint au départ, et borné par nuit.
 * Aucun nom ni numéro dans les journaux.
 */
const LOT = 100, PAGE = 1000, PAGES_MAX = 30;
const ANCIENNES = (etabId: string, limite: string) => supabaseAdmin.from("reservations").select("id", { count: "exact", head: true }).eq("etablissement_id", etabId).lt("jour", limite).neq("nom", NOM_EFFACE);

/** Retire l'identité de ces réservations. Rend le nombre de lignes écrites ; lève une erreur si la base refuse. */
async function retirerIdentite(etabId: string, ids: readonly string[]): Promise<number> {
  let faites = 0;
  for (let i = 0; i < ids.length; i += LOT) {
    const lot = ids.slice(i, i + LOT), maj = { ...IDENTITE_RETIREE, updated_by: null, updated_at: new Date().toISOString() };
    // Les étiquettes d'une réservation (allergies…) n'existent qu'une fois leur migration appliquée
    let { data, error } = await supabaseAdmin.from("reservations").update({ ...maj, etiquettes: [] }).eq("etablissement_id", etabId).in("id", lot).select("id");
    if (error && absentEnBase(error)) ({ data, error } = await supabaseAdmin.from("reservations").update(maj).eq("etablissement_id", etabId).in("id", lot).select("id"));
    if (error) throw new Error(error.code ?? "erreur");
    faites += (data ?? []).length;
    // Le texte des messages envoyés au client suit ; colonne absente tant que sa migration n'est pas appliquée
    const { error: e2 } = await supabaseAdmin.from("reservation_journal").update({ contenu: null }).in("reservation_id", lot).not("contenu", "is", null);
    if (e2 && !absentEnBase(e2)) throw new Error(e2.code ?? "erreur");
  }
  return faites;
}

/** Les fiches trop anciennes, `max` au plus. `reste` : il y en a peut-être d'autres (limite atteinte, ou fichier trop long pour une seule passe). */
async function fichesAnciennes(etabId: string, limite: string, max: number): Promise<{ ids: string[]; reste: boolean }> {
  const ids: string[] = [], borne = `${limite}T00:00:00.000Z`;
  for (let page = 0; page < PAGES_MAX; page++) {
    const { data, error } = await supabaseAdmin.from("reservation_clients").select("id, created_at, updated_at, importe_le").eq("etablissement_id", etabId).lt("created_at", borne).order("created_at").order("id").range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(error.code ?? "erreur");
    const fiches = (data ?? []) as { id: string; created_at: string; updated_at: string | null; importe_le: string | null }[], recentes = new Set<string>();
    for (let i = 0; i < fiches.length; i += LOT) {
      const { data: lues, error: e2 } = await supabaseAdmin.from("reservations").select("client_id").eq("etablissement_id", etabId).gte("jour", limite).in("client_id", fiches.slice(i, i + LOT).map((f) => f.id)).limit(PAGE * 5);
      if (e2) throw new Error(e2.code ?? "erreur");
      for (const r of lues ?? []) if (r.client_id) recentes.add(r.client_id as string);
    }
    for (const id of fichesAEffacer(fiches, recentes, limite)) { if (ids.length >= max) return { ids, reste: true }; ids.push(id); }
    if (fiches.length < PAGE) return { ids, reste: false };
  }
  return { ids, reste: true };
}

/** Ce que l'effacement retirerait aujourd'hui, sans rien écrire */
export async function compterPurge(etabId: string, limite: string): Promise<ComptePurge> {
  const { count, error } = await ANCIENNES(etabId, limite);
  if (error) throw new Error(error.code ?? "erreur");
  const f = await fichesAnciennes(etabId, limite, Infinity);
  return { limite, reservations: count ?? 0, fiches: f.ids.length, reste: f.reste };
}

/**
 * L'effacement d'une nuit pour un établissement. Les réservations d'abord ; les fiches seulement quand plus aucune
 * réservation ancienne ne porte de nom, pour qu'une fiche effacée ne laisse pas derrière elle une réservation à son nom.
 */
export async function purger(etabId: string, limite: string, max = PURGE_MAX_PAR_NUIT): Promise<ComptePurge> {
  const { data, error } = await supabaseAdmin.from("reservations").select("id").eq("etablissement_id", etabId).lt("jour", limite).neq("nom", NOM_EFFACE).order("jour").order("id").limit(max + 1);
  if (error) throw new Error(error.code ?? "erreur");
  const anciennes = (data ?? []).map((r) => r.id as string), reste = anciennes.length > max;
  const reservations = await retirerIdentite(etabId, anciennes.slice(0, max));
  if (reste) return { limite, reservations, fiches: 0, reste: true };
  const f = await fichesAnciennes(etabId, limite, max);
  let fiches = 0;
  for (let i = 0; i < f.ids.length; i += LOT) {
    // Revérifié à l'écriture : une fiche modifiée entre la lecture et ici n'est pas effacée
    const { data: parties, error: e2 } = await supabaseAdmin.from("reservation_clients").delete().eq("etablissement_id", etabId).in("id", f.ids.slice(i, i + LOT)).lt("updated_at", `${limite}T00:00:00.000Z`).select("id");
    if (e2) throw new Error(e2.code ?? "erreur");
    fiches += (parties ?? []).length;
  }
  return { limite, reservations, fiches, reste: f.reste };
}

export type Effacement = { ok: true; reservations: number } | { erreur: string; status: number };
/**
 * Un client demande l'effacement de ses données : toutes ses réservations perdent leur identité (celles de sa fiche et
 * celles prises avec son numéro), ses appels notés et sa fiche sont effacés. Refusé tant qu'il a une réservation à venir.
 */
export async function effacerClient(etabId: string, id: string, aujourdhui: string): Promise<Effacement> {
  const { data: fiche, error } = await supabaseAdmin.from("reservation_clients").select("id, telephone").eq("etablissement_id", etabId).eq("id", id).maybeSingle();
  if (error) return { erreur: "La fiche n'a pas pu être lue. Rien n'est effacé, réessayez.", status: 500 };
  if (!fiche) return { erreur: "Fiche introuvable.", status: 404 };
  const tel = (fiche.telephone as string | null) || null, siennes = new Map<string, { jour: string; statut: StatutResa }>();
  for (const [colonne, valeur] of [["client_id", id], ["telephone", tel]] as const) {
    if (!valeur) continue;
    for (let debut = 0; ; debut += PAGE) {
      const { data, error: e2 } = await supabaseAdmin.from("reservations").select("id, jour, statut").eq("etablissement_id", etabId).eq(colonne, valeur).order("id").range(debut, debut + PAGE - 1);
      if (e2) return { erreur: "Ses réservations n'ont pas pu être lues. Rien n'est effacé, réessayez.", status: 500 };
      for (const r of data ?? []) siennes.set(r.id as string, { jour: r.jour as string, statut: r.statut as StatutResa });
      if ((data ?? []).length < PAGE) break;
    }
  }
  if ([...siennes.values()].some((r) => r.jour >= aujourdhui && compte(r))) return { erreur: "Ce client a une réservation aujourd'hui ou à venir. Annulez-la d'abord, ou attendez qu'elle soit passée. Rien n'est effacé.", status: 409 };
  try {
    const reservations = await retirerIdentite(etabId, [...siennes.keys()]);
    if (tel) {
      const { error: e3 } = await supabaseAdmin.from("reservation_appels").delete().eq("etablissement_id", etabId).eq("telephone", tel);
      if (e3 && !absentEnBase(e3)) throw new Error(e3.code ?? "erreur");
    }
    const { error: e4 } = await supabaseAdmin.from("reservation_clients").delete().eq("etablissement_id", etabId).eq("id", id);
    if (e4) throw new Error(e4.code ?? "erreur");
    console.info("[donnees] une fiche effacée à la demande, réservations rendues anonymes :", reservations);
    return { ok: true, reservations };
  } catch (x) {
    console.error("[donnees] effacement interrompu :", x instanceof Error ? x.message : "erreur");
    return { erreur: "L'effacement s'est arrêté en route. Relancez-le : il reprend où il s'est arrêté.", status: 500 };
  }
}

/**
 * Ce que les pages publiques disent au client sur ses données ; null tant que la société et l'adresse de contact ne sont
 * pas saisies. La ligne sur les appels n'apparaît que si le téléphone est branché ; en cas de doute, elle y est.
 */
export async function informationDe(etabId: string, d: DonneesClients): Promise<InformationPublique | null> {
  if (!informationComplete(d)) return null;
  const { data, error } = await supabaseAdmin.from("reservation_telephonie").select("etablissement_id").eq("etablissement_id", etabId).maybeSingle();
  return { responsable: d.responsable, contact: d.contact, dureeMois: d.dureeMois, appels: error ? !absentEnBase(error) : !!data };
}
