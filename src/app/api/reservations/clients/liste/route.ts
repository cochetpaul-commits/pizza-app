import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { VENUS, type StatutResa } from "@/lib/reservations";
import { TAILLE_PAGE, analyserRecherche, filtresRecherche, habituesParLeCahier, lireFiltre, lirePage, seuilHabitues, type LigneFichier } from "@/lib/reservationsFichier";
import { frequenceClient } from "@/lib/reservationsFrequence";
import { maintenantParis } from "@/lib/reservationsPublic";
import { accesReservations, lireReglagesEtab } from "../../acces";
import { absentEnBase } from "../../courriel";
import { lireCatalogueEtab } from "../../etiquettes";

export const runtime = "nodejs";

/**
 * La liste du fichier clients (23/12/2026), page /reservations/clients. Réservée aux managers et à la direction qui ont
 * le cahier (un équipier reçoit 403 : il garde seulement la fiche ouverte depuis une réservation), et bornée à
 * l'établissement en cours.
 *
 * POST { recherche?, filtre?, page? } : une lecture, faite en POST pour que le nom, le numéro ou l'adresse cherchés
 *   voyagent dans le corps de la demande et pas dans l'adresse de la page ni de cette route (ces adresses sont gardées
 *   dans les journaux de l'hébergeur et l'historique du navigateur). Rien n'est écrit.
 *   Limite connue : entre ce serveur et Supabase, les filtres (mot cherché, numéro) figurent dans l'adresse de la requête
 *   envoyée à la base, comme pour toutes les lectures par numéro du cahier. L'éviter demanderait une fonction en base
 *   appelée en POST, donc un changement de base (à voir avec la discussion Sécurité).
 *   `recherche` : nom, prénom, numéro (entier ou 4 chiffres au moins) ou e-mail (analyserRecherche).
 *   `filtre` : tous | habitues | bloques | accord. `page` : à partir de 1.
 * 200 { clients, total, page, parPage, catalogueEtiquettes, niveaux, aide?, habituesIncomplets?, venuesIncompletes? } : `catalogueEtiquettes` est
 *   le catalogue des étiquettes (catégories et couleurs, null s'il n'a pas pu être lu), pour teinter les étiquettes ; 50 fiches au plus (TAILLE_PAGE), quel que soit ce
 *   qui est reçu ; triées par dernière mise à jour, puis nom. `total` : le nombre de fiches qui répondent à la recherche
 *   et au filtre. `aide` : la recherche est trop courte, rien n'a été cherché. `habituesIncomplets` : le cahier porte
 *   trop de venues pour toutes les compter, ou trop d'habitués : ceux qui sont venus le moins souvent peuvent manquer. `venuesIncompletes` : les fiches de
 *   la page portent plus de 5 000 venues et absences, les plus anciennes ne sont pas comptées (la fiche ouverte, elle,
 *   relit les siennes).
 * `niveaux` : les niveaux d'habitués réglés (vide sinon), pour dire celui de chaque client. Le filtre « habitues » part du
 *   plus haut niveau réglé, ou de 5 venues si la liste des niveaux est vidée (seuilHabitues).
 * 400 envoi illisible ; 403 hors managers et direction ; 409 colonnes absentes (migration « reservation_clients_import »
 * non appliquée) ; 500 base muette.
 * Aucune donnée de fiche ni aucun mot cherché dans les journaux : seulement le code de l'erreur de la base.
 */
const COLONNES = "id, nom, prenom, telephone, email, visites_importees, importe_le, absence_importee, bloque, etiquettes, optin_email, updated_at";
const PAS_PRETE = "Le fichier clients ne peut pas encore être montré : une mise à jour de la base de données (« reservation_clients_import ») n'est pas appliquée.";
const ECHEC = "Le fichier clients n'a pas pu être lu. Réessayez.";
/** Bornes du filtre « Habitués » : venues du cahier relues (les plus récentes d'abord), clients à vérifier, identifiants posés dans le filtre */
const VENUES_MAX = 10_000, CANDIDATS_MAX = 1_000, IDS_MAX = 120;
/** Une lecture de la base rend 1 000 lignes au plus ; venues et absences des fiches d'une page : 5 000 réservations relues au plus */
const TRANCHE = 1000, RESERVATIONS_PAGE_MAX = 5000;

const non = (error: string, status: number) => NextResponse.json({ error }, { status });
const journal = (etape: string, e: { code?: string } | null) => console.error(`[reservations] fichier clients, ${etape} :`, e?.code ?? "erreur");

type Brute = {
  id: string; nom: string | null; prenom: string | null; telephone: string; email: string | null; visites_importees: number | null; importe_le: string | null;
  absence_importee: boolean | null; bloque: boolean | null; etiquettes: string[] | null; optin_email: boolean | null; updated_at: string | null;
};

/**
 * Les habitués qui le sont grâce au cahier : clients dont les venues d'avant le cahier ne suffisent pas, mais qui
 * passent le seuil avec leurs venues notées ici. null si la lecture échoue.
 */
async function habituesDuCahier(etabId: string, seuil: number): Promise<{ ids: string[]; incomplet: boolean } | null> {
  const venues = new Map<string, number>();
  let incomplet = false;
  for (let debut = 0; debut < VENUES_MAX; debut += 1000) {
    const { data, error } = await supabaseAdmin.from("reservations").select("client_id").eq("etablissement_id", etabId).in("statut", VENUS).not("client_id", "is", null)
      .order("jour", { ascending: false }).order("id").range(debut, debut + 999);
    if (error) { journal("venues", error); return null; }
    for (const l of data ?? []) if (typeof l.client_id === "string") venues.set(l.client_id, (venues.get(l.client_id) ?? 0) + 1);
    if ((data ?? []).length < 1000) break;
    if (debut + 1000 >= VENUES_MAX) incomplet = true;
  }
  // Seuls ceux à qui il manque des venues d'avant le cahier sont à vérifier ; les plus assidus d'abord
  const aVerifier = [...venues.entries()].sort((x, y) => y[1] - x[1]).map(([id]) => id);
  if (aVerifier.length > CANDIDATS_MAX) incomplet = true;
  const importees = new Map<string, number>();
  for (let i = 0; i < Math.min(aVerifier.length, CANDIDATS_MAX); i += 100) {
    const { data, error } = await supabaseAdmin.from("reservation_clients").select("id, visites_importees").eq("etablissement_id", etabId).in("id", aVerifier.slice(i, i + 100));
    if (error) { journal("venues importées", error); return null; }
    for (const l of data ?? []) importees.set(l.id as string, Number(l.visites_importees) || 0);
  }
  // Une fiche non relue (au-delà de la borne, ou d'un autre établissement) ne compte pas
  const relues = new Map([...venues].filter(([id]) => importees.has(id)));
  const ids = habituesParLeCahier(relues, importees, seuil);
  if (ids.length > IDS_MAX) incomplet = true;
  return { ids: ids.slice(0, IDS_MAX), incomplet };
}

export async function POST(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.manager) return non("Le fichier clients est réservé aux managers et à la direction.", 403);
  const corps = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!corps || typeof corps !== "object" || Array.isArray(corps)) return non("Envoi illisible.", 400);

  const recherche = analyserRecherche(corps.recherche), filtre = lireFiltre(corps.filtre);
  let page = lirePage(corps.page);
  if (recherche.type === "incomplete") return NextResponse.json({ clients: [], total: 0, page: 1, parPage: TAILLE_PAGE, aide: recherche.aide });

  // Les niveaux illisibles n'empêchent pas la liste ; seul le filtre « Habitués » en dépend, et se tait plutôt que de compter faux
  const niveaux = await lireReglagesEtab(a.etabId).then((r) => r.habitues, () => null);
  if (!niveaux && filtre === "habitues") return non(ECHEC, 500);
  const seuil = seuilHabitues(niveaux);
  let habitues: { ids: string[]; incomplet: boolean } | null = null;
  if (filtre === "habitues") {
    habitues = await habituesDuCahier(a.etabId, seuil);
    if (!habitues) return non(ECHEC, 500);
  }
  const lire = (p: number) => {
    let q = supabaseAdmin.from("reservation_clients").select(COLONNES, { count: "exact" }).eq("etablissement_id", a.etabId);
    if (filtre === "bloques") q = q.eq("bloque", true);
    if (filtre === "accord") q = q.eq("optin_email", true);
    // Les identifiants viennent de la base (uuid) : rien de ce qui est tapé n'entre dans cette condition
    if (habitues) q = q.or([`visites_importees.gte.${seuil}`, ...(habitues.ids.length > 0 ? [`id.in.(${habitues.ids.join(",")})`] : [])].join(","));
    for (const condition of filtresRecherche(recherche)) q = q.or(condition);
    return q.order("updated_at", { ascending: false }).order("nom").order("id").range((p - 1) * TAILLE_PAGE, p * TAILLE_PAGE - 1);
  };
  let lue = await lire(page);
  // Page au-delà de la dernière (des fiches ont quitté le filtre entre-temps) : on revient à la première
  if (lue.error && lue.error.code === "PGRST103" && page > 1) { page = 1; lue = await lire(1); }
  if (lue.error) {
    if (absentEnBase(lue.error)) return non(PAS_PRETE, 409);
    journal("lecture", lue.error);
    return non(ECHEC, 500);
  }
  const brutes = ((lue.data ?? []) as unknown as Brute[]).slice(0, TAILLE_PAGE);

  // Venues et dernière visite notées dans le cahier, pour les seules fiches de la page
  const cahier = new Map<string, { venues: number; derniere: string | null; absences: number; jours: string[] }>();
  let venuesIncompletes = false;
  if (brutes.length > 0) {
    // La base ne rend jamais plus de 1 000 lignes par lecture, quelle que soit la limite demandée : on lit par
    // tranches, dans un ordre stable, les seuls états qui comptent (venu, pas venu), les plus récents d'abord
    const ids = brutes.map((b) => b.id);
    for (let debut = 0; debut < RESERVATIONS_PAGE_MAX; debut += TRANCHE) {
      const { data, error } = await supabaseAdmin.from("reservations").select("client_id, jour, statut").eq("etablissement_id", a.etabId).in("client_id", ids)
        .in("statut", [...VENUS, "no_show"]).order("jour", { ascending: false }).order("id").range(debut, debut + TRANCHE - 1);
      if (error) { journal("réservations", error); return non(ECHEC, 500); }
      for (const r of (data ?? []) as { client_id: string; jour: string; statut: string }[]) {
        const c = cahier.get(r.client_id) ?? { venues: 0, derniere: null, absences: 0, jours: [] };
        if (VENUS.includes(r.statut as StatutResa)) { c.venues++; c.derniere ??= r.jour; c.jours.push(r.jour); }
        if (r.statut === "no_show") c.absences++;
        cahier.set(r.client_id, c);
      }
      if ((data ?? []).length < TRANCHE) break;
      if (debut + TRANCHE >= RESERVATIONS_PAGE_MAX) venuesIncompletes = true;
    }
  }
  const aujourdhui = maintenantParis(new Date()).jour;
  const clients: LigneFichier[] = brutes.map((b) => {
    const c = cahier.get(b.id), importees = Math.max(0, Number(b.visites_importees) || 0);
    return {
      id: b.id, nom: b.nom ?? "", prenom: b.prenom ?? null, telephone: b.telephone, email: b.email ?? null,
      visites: importees + (c?.venues ?? 0), visites_importees: importees, derniere: c?.derniere ?? null,
      // Venues lues en partie seulement : pas de tag plutôt qu'un tag faux
      frequence: venuesIncompletes ? null : frequenceClient({ jours: c?.jours ?? [], importees, importeLe: b.importe_le, aujourdhui }),
      etiquettes: Array.isArray(b.etiquettes) ? b.etiquettes : [], bloque: b.bloque === true, deja_absent: b.absence_importee === true || (c?.absences ?? 0) > 0,
      optin_email: b.optin_email === true, maj: b.updated_at ?? null,
    };
  });
  // Les couleurs des étiquettes viennent du catalogue (entier : la liste est réservée aux managers et à la direction).
  // Illisible : la liste s'affiche quand même, étiquettes en gris.
  const catalogueEtiquettes = await lireCatalogueEtab(a.etabId).then((c) => c.catalogue, () => null);
  return NextResponse.json({ clients, total: lue.count ?? clients.length, page, parPage: TAILLE_PAGE, catalogueEtiquettes, niveaux: niveaux ?? [], ...(habitues?.incomplet ? { habituesIncomplets: true } : {}), ...(venuesIncompletes ? { venuesIncompletes: true } : {}) });
}
