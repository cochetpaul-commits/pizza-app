import { TEINTES, cleEtiquette, type TeinteEtiquette } from "@/lib/reservationsEtiquettes";

/**
 * Les niveaux d'habitués (24/12/2026) : un nom, un nombre de venues à partir duquel il s'applique, une teinte de la
 * palette des étiquettes. Réglés par le restaurant (cadre « Habitués » des réglages du cahier, champ `habitues`).
 * Tant qu'il n'a rien enregistré, NIVEAUX_DEPART s'applique ; une liste vidée exprès reste vide, et les écrans ne
 * montrent alors que le nombre de venues.
 * Le niveau est un calcul fait à l'affichage, jamais une étiquette écrite sur la fiche du client.
 * Du calcul seulement, ni écran ni base (testé dans __tests__/reservationsNiveaux.test.ts).
 */
export type NiveauHabitue = { nom: string; /** À partir de tant de venues (cahier et avant le cahier, ensemble) */ des: number; couleur: TeinteEtiquette };
/**
 * Les seuils de l'ancien outil sur le nombre de venues (bon client 1 à 2, très bon client 3 à 8, excellent client plus
 * de 8, d'après son aide en ligne), avec des noms plus parlants pour l'équipe, annoncés à Paul le 24/12/2026.
 */
export const NIVEAUX_DEPART: readonly NiveauHabitue[] = [
  { nom: "Déjà venu", des: 1, couleur: "gris" },
  { nom: "Régulier", des: 3, couleur: "bleu" },
  { nom: "Habitué", des: 9, couleur: "violet" },
];
export const BORNES_NIVEAUX = { niveaux: 8, nom: 40, venues: 1000 };

const lireNom = (v: unknown): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim() : "");

/**
 * Les niveaux saisis, contrôlés sans rien corriger en silence : ce qui ne tient pas debout est refusé avec une phrase à
 * montrer telle quelle. Rendus du plus petit nombre de venues au plus grand.
 */
export function validerNiveaux(brut: unknown): { niveaux: NiveauHabitue[] } | { erreur: string } {
  if (!Array.isArray(brut)) return { erreur: "Les niveaux d'habitués sont illisibles." };
  if (brut.length > BORNES_NIVEAUX.niveaux) return { erreur: `${BORNES_NIVEAUX.niveaux} niveaux au plus.` };
  const niveaux: NiveauHabitue[] = [];
  for (const x of brut) {
    const n = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const nom = lireNom(n.nom);
    if (!nom) return { erreur: "Un niveau n'a pas de nom." };
    if (nom.length > BORNES_NIVEAUX.nom) return { erreur: `Le nom d'un niveau tient en ${BORNES_NIVEAUX.nom} caractères au plus.` };
    if (typeof n.des !== "number" || !Number.isInteger(n.des) || n.des < 1 || n.des > BORNES_NIVEAUX.venues) return { erreur: `« ${nom} » : indiquez à partir de combien de venues, entre 1 et ${BORNES_NIVEAUX.venues}.` };
    if (!TEINTES.includes(n.couleur as TeinteEtiquette)) return { erreur: `« ${nom} » : choisissez une couleur.` };
    if (niveaux.some((v) => cleEtiquette(v.nom) === cleEtiquette(nom))) return { erreur: `Deux niveaux s'appellent « ${nom} ».` };
    const meme = niveaux.find((v) => v.des === n.des);
    if (meme) return { erreur: `« ${meme.nom} » et « ${nom} » commencent au même nombre de venues.` };
    niveaux.push({ nom, des: n.des, couleur: n.couleur as TeinteEtiquette });
  }
  return { niveaux: niveaux.sort((a, b) => a.des - b.des) };
}

/** Les niveaux lus de la base : une ligne qui ne tient pas debout, ou en double, est laissée de côté */
export function lireNiveaux(brut: unknown): NiveauHabitue[] {
  if (!Array.isArray(brut)) return [];
  let sortie: NiveauHabitue[] = [];
  for (const x of brut) {
    const v = validerNiveaux([...sortie, x]);
    if ("niveaux" in v) sortie = v.niveaux;
  }
  return sortie;
}

/** Les venues qui comptent : celles notées dans le cahier et celles d'avant le cahier */
export const venuesDuClient = (cahier: number, importees: number | null | undefined): number => Math.max(0, cahier) + Math.max(0, importees ?? 0);

/** Ses venues sans la visite de la ligne regardée : un nouveau client qui arrive reste nouveau, il n'est pas « déjà venu ». null : pas lues. */
export const venuesHorsVisite = (venues: number | null | undefined, visiteComptee: boolean): number | null => (venues == null ? null : Math.max(0, venues - (visiteComptee ? 1 : 0)));

/** Le niveau d'un client : le plus haut dont le nombre de venues est atteint. null : aucun niveau réglé, ou pas encore atteint. */
export function niveauClient(niveaux: readonly NiveauHabitue[] | null | undefined, venues: number): NiveauHabitue | null {
  let atteint: NiveauHabitue | null = null;
  for (const n of niveaux ?? []) if (venues >= n.des && (!atteint || n.des > atteint.des)) atteint = n;
  return atteint;
}

/** Le nombre de venues du plus haut niveau, qui sert de seuil au filtre « Habitués » ; null tant qu'aucun niveau n'est réglé */
export const dernierNiveau = (niveaux: readonly NiveauHabitue[] | null | undefined): number | null => (niveaux?.length ? Math.max(...niveaux.map((n) => n.des)) : null);
