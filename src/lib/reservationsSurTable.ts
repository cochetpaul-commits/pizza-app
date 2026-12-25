import { ATTENTION, INFO, MAUVAIS, MUTED, teinte } from "@/components/ui/charte";
import type { Reservation, StatutResa } from "@/lib/reservations";
import type { TablePlan } from "@/lib/reservationsPlan";

/**
 * Ce qu'une table du plan montre (24/12/2026, demande de Paul) : le nom coupé proprement selon la place, la table partagée
 * entre deux réservations qui se suivent, et les chaises autour. Du calcul seulement ; le dessin est dans TableDuPlan.tsx.
 */
/**
 * La couleur de chaque état, la même sur le plan, dans la liste, le tiroir et la fiche client. Toutes différentes (demande de
 * Paul du 24/12/2026) : dans la liste, l'état ne se lit plus qu'à sa couleur et à son picto. Assez foncées pour un picto blanc.
 */
export const COULEUR_ETAT: Record<StatutResa, string> = {
  en_attente: ATTENTION, confirmee: INFO, a_reconfirmer: "#7a4a1e", reconfirmee: "#0e7490",
  arrivee: "#4d9a4a", assise: "#2b5a2a", addition: "#6d4bb5",
  terminee: MUTED, annulee: "#8f897e", no_show: MAUVAIS, liste_attente: "#a1458a",
};
/** En retard : à part de tous les états */
export const COULEUR_RETARD = "#d9480f";
/** Le remplissage d'une table occupée : assez pâle pour que le texte y reste noir et lisible (contraste vérifié dans reservationsSurTable.test.ts) */
export const fondTable = (statut: StatutResa): string => teinte(COULEUR_ETAT[statut], 0.22);

/** Les places d'une table sur le plan : deux réservations au plus, les autres se lisent dans la liste (« +1 ») */
export type PartsTable = { parts: Reservation[]; reste: number; actives: Reservation[] };
/** Qui montrer sur la table, parmi ses réservations du service, dans l'ordre de leur heure : ceux qui sont repartis laissent leur place à la suivante */
export function partsTable(resas: readonly Reservation[]): PartsTable {
  const actives = resas.filter((r) => r.statut !== "terminee").sort((a, b) => a.heure.localeCompare(b.heure));
  return { parts: actives.slice(0, 2), reste: Math.max(0, actives.length - 2), actives };
}

/** La largeur d'un texte en gras, à peu près et plutôt large : elle décide de la façon d'écrire un nom, sans mesurer l'écran */
export function largeurTexte(texte: string, taille: number): number {
  let n = 0;
  for (const c of texte) n += /[iIljtfr.,:'’ ·|!-]/.test(c) ? 0.36 : /[mwMWœæŒÆ@]/.test(c) ? 0.92 : /[A-ZÀ-ÞŸ]/.test(c) ? 0.72 : 0.6;
  return n * taille;
}
/** Coupé à la largeur, avec des points de suspension ; jamais une espace juste avant */
function couper(texte: string, largeur: number, taille: number): string {
  if (largeurTexte(texte, taille) <= largeur) return texte;
  const lettres = [...texte];
  while (lettres.length > 1 && largeurTexte(`${lettres.join("")}…`, taille) > largeur) lettres.pop();
  return `${lettres.join("").replace(/[\s.'’-]+$/, "")}…`;
}
/**
 * Le nom sur la table : « Prénom Nom » s'il tient, sur une ligne ou sur deux ; sinon l'initiale du prénom et le nom,
 * sur une ligne ou sur deux ; sinon le nom seul ; sinon le nom coupé avec des points de suspension. Le nom entier reste dans le pop-up et dans le libellé lu à voix haute.
 */
export function lignesNom(r: Pick<Reservation, "nom" | "prenom" | "prenom_fiche">, largeur: number, lignes: number, taille: number): string[] {
  const prenom = (r.prenom || r.prenom_fiche || "").trim(), nom = (r.nom ?? "").trim(), tient = (t: string) => largeurTexte(t, taille) <= largeur;
  if (!prenom || !nom) return [couper(prenom || nom, largeur, taille)];
  if (tient(`${prenom} ${nom}`)) return [`${prenom} ${nom}`];
  if (lignes >= 2 && tient(prenom) && tient(nom)) return [prenom, nom];
  const initiale = `${[...prenom][0].toUpperCase()}.`;
  if (tient(`${initiale} ${nom}`)) return [`${initiale} ${nom}`];
  // Le nom entier vaut mieux que l'initiale et un nom coupé
  if (tient(nom)) return lignes >= 2 ? [initiale, nom] : [nom];
  return [couper(nom, largeur, taille)];
}
/** Une fois les clients assis, `temps` (« 1h36 ») remplace l'heure d'arrivée. « 20:00 · 2 p », sinon « 20:00 · 2 », sinon sur deux lignes, sinon l'heure seule (les couverts sont dans le pop-up) */
export function lignesInfo(r: Pick<Reservation, "heure" | "couverts">, largeur: number, lignes: number, taille: number, temps: string | null = null): string[] {
  const debut = temps ?? r.heure;
  for (const t of [`${debut} · ${r.couverts} p`, `${debut} · ${r.couverts}`]) if (largeurTexte(t, taille) <= largeur) return [t];
  return lignes >= 2 ? [debut, `${r.couverts} p`] : [debut];
}

/** Une chaise autour d'une table : son centre par rapport à celui de la table, en centimètres, et son angle */
export type Chaise = { x: number; y: number; angle: number };
/** L'écart entre le bord de la table et le milieu d'une chaise, et la place qu'une chaise demande le long d'un bord (cm) */
export const RECUL_CHAISE = 9, PAS_CHAISE = 55;
/** Les chaises d'une table, une par place : en cercle autour d'une table ronde ; face à face sinon, les bouts pour ce qui reste.
 * `tournee` change leur sens quand la forme ne le donne pas : une carrée d'un quart de tour, une ronde d'un demi-écart. */
export function chaisesDe(t: Pick<TablePlan, "forme" | "l" | "p" | "max" | "tournee">): Chaise[] {
  const n = Math.min(t.max, 24);
  if (t.forme === "rond") return Array.from({ length: n }, (_, i) => {
    const a = ((i + (t.tournee ? 0.5 : 0)) / n) * 2 * Math.PI - Math.PI / 2;
    return { x: Math.cos(a) * (t.l / 2 + RECUL_CHAISE), y: Math.sin(a) * (t.p / 2 + RECUL_CHAISE), angle: (a * 180) / Math.PI + 90 };
  });
  const couche = t.l === t.p ? !t.tournee : t.l > t.p, long = couche ? t.l : t.p, parBord = Math.max(1, Math.floor(long / PAS_CHAISE));
  // Les deux longs côtés d'abord ; au-delà de ce qu'ils portent, un bout puis l'autre ; au-delà encore, on se serre sur les longs côtés
  const bouts = Math.min(2, Math.max(0, n - 2 * parBord)), cotes = n - bouts, un = Math.ceil(cotes / 2), deux = cotes - un;
  const cote = (k: number, signe: 1 | -1): Chaise[] => Array.from({ length: k }, (_, i) => {
    const le = ((i + 0.5) / k - 0.5) * long, de = signe * ((couche ? t.p : t.l) / 2 + RECUL_CHAISE);
    return couche ? { x: le, y: de, angle: 0 } : { x: de, y: le, angle: 90 };
  });
  const bout = (signe: 1 | -1): Chaise => (couche ? { x: signe * (t.l / 2 + RECUL_CHAISE), y: 0, angle: 90 } : { x: 0, y: signe * (t.p / 2 + RECUL_CHAISE), angle: 0 });
  return [...cote(un, -1), ...cote(deux, 1), ...([-1, 1] as const).slice(0, bouts).map(bout)];
}
