import { cleNom, toutesTables, type PlanSalle } from "@/lib/reservationsPlan";

/**
 * Les préférences d'un client du cahier (26/12/2026) : ses tables préférées, dans l'ordre, et ses plats habituels.
 * Deux colonnes de `reservation_clients` (migration « reservation_clients_preferences », écrite, à appliquer avec
 * l'accord de Paul) : `tables_preferees` (noms de tables du plan, 6 au plus) et `plats_habituels` (12 au plus).
 * Un plat habituel garde un instantané de son nom et de son type : quand la carte change, la fiche dit encore ce que
 * le client prenait, avec la mention « plus à la carte ».
 * Du calcul seulement, ni écran ni base (testé dans __tests__/reservationsPreferences.test.ts).
 */
export const TABLES_PREFEREES_MAX = 6;
export const PLATS_HABITUELS_MAX = 12;
export const NOTE_PLAT_MAX = 80;
export const RECHERCHE_PLATS_MAX = 20;
const NOM_PLAT_MAX = 120, TYPE_PLAT_MAX = 60, ID_PLAT = /^[\w-]{1,64}$/;

const uneLigne = (s: string): string => s.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
const sansAccent = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Un plat de la carte actuelle, tel que la recherche le rend : jamais de prix ni de coût */
export type PlatCarte = { id: string; nom: string; type: string };
/** Un plat habituel rangé sur la fiche : l'identifiant du plat à la carte, et l'instantané de son nom et de son type */
export type PlatHabituel = { id: string; nom: string; type: string; note?: string };
/** Un plat habituel tel que la fiche le montre */
export type PlatHabituelLu = PlatHabituel & { /** Vrai : ce plat n'est plus à la carte de l'établissement */ plusALaCarte: boolean };
/** Ce que l'écran envoie pour un plat habituel : son identifiant et, s'il y en a une, une courte note (« sans glaçons ») */
export type SaisiePlat = { id: string; note?: string };

/* ── Tables préférées ──────────────────────────────────── */

/** Les tables préférées lues en base : des noms, sans répétition, 6 au plus ; tout le reste est écarté */
export function lireTablesPreferees(brut: unknown): string[] {
  const vues = new Set<string>(), sortie: string[] = [];
  for (const n of Array.isArray(brut) ? brut : []) {
    const nom = typeof n === "string" ? n.trim() : "";
    if (!nom || vues.has(cleNom(nom)) || sortie.length >= TABLES_PREFEREES_MAX) continue;
    vues.add(cleNom(nom)); sortie.push(nom);
  }
  return sortie;
}

/** Forme de ce que l'écran envoie : une liste de noms, sans répétition, 6 au plus. Rien n'est coupé en silence. */
export function formeTablesPreferees(brut: unknown): { tables: string[] } | { erreur: string } {
  if (!Array.isArray(brut) || brut.some((n) => typeof n !== "string")) return { erreur: "Les tables préférées sont illisibles." };
  const noms = (brut as string[]).map((n) => n.trim());
  if (noms.some((n) => !n || n.length > 30)) return { erreur: "Une table préférée n'a pas de nom lisible." };
  if (new Set(noms.map(cleNom)).size !== noms.length) return { erreur: "Une table est deux fois dans les tables préférées." };
  if (noms.length > TABLES_PREFEREES_MAX) return { erreur: `Un client a ${TABLES_PREFEREES_MAX} tables préférées au plus.` };
  return { tables: noms };
}

/**
 * Les tables préférées face au plan de l'établissement : chacune doit être une table du plan. Elles sont rendues sous
 * le nom que la table porte dans le plan, dans l'ordre choisi (la première est la préférée).
 */
export function validerTablesPreferees(brut: unknown, plan: Pick<PlanSalle, "salles">): { tables: string[] } | { erreur: string } {
  const forme = formeTablesPreferees(brut);
  if ("erreur" in forme) return forme;
  const duPlan = new Map(toutesTables(plan).map((t) => [cleNom(t.nom), t.nom]));
  const inconnue = forme.tables.find((n) => !duPlan.has(cleNom(n)));
  if (inconnue !== undefined) return { erreur: `La table ${inconnue} n'est pas (ou plus) dans le plan de salle : retirez-la des tables préférées.` };
  return { tables: forme.tables.map((n) => duPlan.get(cleNom(n)) as string) };
}

/** Les tables préférées qui ne sont plus dans le plan (table retirée ou renommée depuis) : la fiche les signale */
export function tablesHorsPlan(tables: readonly string[], plan: Pick<PlanSalle, "salles">): string[] {
  const duPlan = new Set(toutesTables(plan).map((t) => cleNom(t.nom)));
  return tables.filter((n) => !duPlan.has(cleNom(n)));
}

/* ── Plats habituels ───────────────────────────────────── */

/** Les plats habituels lus en base ; ce qui est illisible est écarté */
export function lirePlatsHabituels(brut: unknown): PlatHabituel[] {
  const vus = new Set<string>(), sortie: PlatHabituel[] = [];
  for (const b of Array.isArray(brut) ? brut : []) {
    if (!b || typeof b !== "object") continue;
    const p = b as Record<string, unknown>;
    const id = typeof p.id === "string" ? p.id : "", nom = typeof p.nom === "string" ? uneLigne(p.nom).slice(0, NOM_PLAT_MAX) : "";
    if (!ID_PLAT.test(id) || !nom || vus.has(id) || sortie.length >= PLATS_HABITUELS_MAX) continue;
    vus.add(id);
    const note = typeof p.note === "string" ? uneLigne(p.note).slice(0, NOTE_PLAT_MAX) : "";
    sortie.push({ id, nom, type: typeof p.type === "string" ? uneLigne(p.type).slice(0, TYPE_PLAT_MAX) : "", ...(note ? { note } : {}) });
  }
  return sortie;
}

/** Forme de ce que l'écran envoie : des identifiants de plats, sans répétition, 12 au plus, une note de 80 caractères au plus */
export function formePlatsHabituels(brut: unknown): { plats: SaisiePlat[] } | { erreur: string } {
  if (!Array.isArray(brut)) return { erreur: "Les plats habituels sont illisibles." };
  const plats: SaisiePlat[] = [], vus = new Set<string>();
  for (const b of brut) {
    if (!b || typeof b !== "object" || Array.isArray(b)) return { erreur: "Un plat habituel est illisible." };
    const p = b as Record<string, unknown>;
    if (typeof p.id !== "string" || !ID_PLAT.test(p.id)) return { erreur: "Un plat habituel est illisible." };
    if (vus.has(p.id)) return { erreur: "Un plat est deux fois dans les habitudes du client." };
    vus.add(p.id);
    if (p.note !== undefined && p.note !== null && typeof p.note !== "string") return { erreur: "La note d'un plat habituel est illisible." };
    const note = typeof p.note === "string" ? uneLigne(p.note) : "";
    if (note.length > NOTE_PLAT_MAX) return { erreur: `La note d'un plat habituel fait ${NOTE_PLAT_MAX} caractères au plus.` };
    plats.push({ id: p.id, ...(note ? { note } : {}) });
  }
  if (plats.length > PLATS_HABITUELS_MAX) return { erreur: `Un client a ${PLATS_HABITUELS_MAX} plats habituels au plus.` };
  return { plats };
}

/**
 * Les plats habituels à écrire, d'après ce que l'écran envoie (identifiants et notes), ce que la fiche porte déjà et la
 * carte actuelle. Le nom et le type ne viennent JAMAIS de l'écran : un plat déjà sur la fiche garde son instantané
 * (même s'il a quitté la carte), un plat nouveau prend le nom et le type que la carte lui donne aujourd'hui. Un plat
 * nouveau qui n'est pas à la carte est refusé.
 */
export function composerPlats(saisis: readonly SaisiePlat[], enBase: readonly PlatHabituel[], carte: readonly PlatCarte[]): { plats: PlatHabituel[] } | { erreur: string } {
  const deja = new Map(enBase.map((p) => [p.id, p])), aLaCarte = new Map(carte.map((p) => [p.id, p]));
  const plats: PlatHabituel[] = [];
  for (const s of saisis) {
    const garde = deja.get(s.id), neuf = aLaCarte.get(s.id);
    if (!garde && !neuf) return { erreur: "Un des plats choisis n'est pas à la carte. Refaites la recherche et choisissez-le dans la liste." };
    const source = garde ?? (neuf as PlatCarte);
    plats.push({ id: source.id, nom: source.nom, type: source.type, ...(s.note ? { note: s.note } : {}) });
  }
  return { plats };
}

/**
 * Chaque plat habituel avec la mention « plus à la carte » quand il n'y est plus. Un plat y est encore si son
 * identifiant y figure, ou, à défaut, si un plat de la carte porte le même nom (sans casse ni accents) : la caisse
 * change parfois ses identifiants sans que la carte ait changé.
 */
export function marquerPlats(plats: readonly PlatHabituel[], carte: readonly PlatCarte[]): PlatHabituelLu[] {
  const ids = new Set(carte.map((p) => p.id)), noms = new Set(carte.map((p) => sansAccent(p.nom)));
  return plats.map((p) => ({ ...p, plusALaCarte: !ids.has(p.id) && !noms.has(sansAccent(p.nom)) }));
}

/** Les types de touches de la caisse qui ne sont pas des plats : messages envoyés en cuisine */
const HORS_CARTE = ["messages", "message"];
/** Une ligne de la caisse est-elle un plat ou une boisson que le client commande ? */
export const estPlatDeCarte = (p: { nom: string; type: string }): boolean => !!p.nom.trim() && !HORS_CARTE.includes(sansAccent(p.type).trim());

/**
 * Recherche dans la carte, sans casse ni accents : chaque mot tapé doit se trouver dans le nom ou le type du plat.
 * Les noms qui commencent par ce qui est tapé viennent d'abord, puis l'ordre alphabétique. 20 résultats au plus ;
 * moins de 2 lettres : rien.
 */
export function chercherPlats(carte: readonly PlatCarte[], recherche: unknown, max = RECHERCHE_PLATS_MAX): PlatCarte[] {
  if (typeof recherche !== "string") return [];
  const texte = sansAccent(uneLigne(recherche).slice(0, 60));
  const mots = texte.split(" ").filter(Boolean).slice(0, 5);
  if (mots.join("").length < 2) return [];
  const trouves = carte.filter((p) => { const ou = `${sansAccent(p.nom)} ${sansAccent(p.type)}`; return mots.every((m) => ou.includes(m)); });
  const debut = (p: PlatCarte) => (sansAccent(p.nom).startsWith(texte) ? 0 : 1);
  return [...trouves].sort((a, b) => debut(a) - debut(b) || a.nom.localeCompare(b.nom, "fr") || a.type.localeCompare(b.type, "fr")).slice(0, Math.max(0, Math.min(max, RECHERCHE_PLATS_MAX)));
}
