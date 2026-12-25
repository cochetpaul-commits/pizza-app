import { COULEUR_TEINTE, LIBELLE_TEINTE, TEINTES, cleEtiquette, type TeinteEtiquette } from "@/lib/reservationsEtiquettes";

/**
 * Le statut d'un client selon son nombre de visites (24/12/2026) : un nom, un nombre de venues à partir duquel il
 * s'applique, une teinte. Montré par un visage (25/12/2026). Réglé par le restaurant (cadre « Statut des clients » des
 * réglages du cahier, champ `habitues`). La fréquence, elle, est un autre tag : voir reservationsFrequence.ts.
 * Tant qu'il n'a rien enregistré, NIVEAUX_DEPART s'applique ; une liste vidée exprès reste vide, et les écrans ne
 * montrent alors que le nombre de venues.
 * Le niveau est un calcul fait à l'affichage, jamais une étiquette écrite sur la fiche du client.
 * Du calcul seulement, ni écran ni base (testé dans __tests__/reservationsNiveaux.test.ts).
 */
export type NiveauHabitue = { nom: string; /** À partir de tant de venues (cahier et avant le cahier, ensemble) */ des: number; couleur: TeinteNiveau };
/** La palette des étiquettes, plus deux teintes propres aux visages. `TEINTES` ne s'allonge pas : c'est aussi la couleur d'une réservation, contrôlée en base. */
export type TeinteNiveau = TeinteEtiquette | "jaune" | "orange";
export const TEINTES_NIVEAU: readonly TeinteNiveau[] = ["jaune", "orange", ...TEINTES];
export const LIBELLE_TEINTE_NIVEAU: Record<TeinteNiveau, string> = { jaune: "Jaune", orange: "Orange", ...LIBELLE_TEINTE };
export const COULEUR_NIVEAU: Record<TeinteNiveau, string> = { ...COULEUR_TEINTE, jaune: "#8f6400", orange: "#b8480a" };
/** Le fond du visage, quand la teinte pâle de sa couleur ne suffirait pas à la reconnaître */
export const FOND_NIVEAU: Partial<Record<TeinteNiveau, string>> = { jaune: "#fbe596", orange: "#fdd3ad", rouge: "#f8c9c4", gris: "#e4e0d8" };
/**
 * Les seuils de l'ancien outil sur le nombre de venues (bon client 1 à 2, très bon client 3 à 8, excellent client plus
 * de 8), ses noms, et les couleurs choisies par Paul le 25/12/2026 : gris (pas encore venu), jaune, orange, rouge.
 */
export const NIVEAUX_DEPART: readonly NiveauHabitue[] = [
  { nom: "Bon client", des: 1, couleur: "jaune" },
  { nom: "Très bon client", des: 3, couleur: "orange" },
  { nom: "Excellent client", des: 9, couleur: "rouge" },
];
/** Les noms de départ du 24/12/2026, enregistrés tels quels par des restaurants : ils se lisent comme ceux d'aujourd'hui (« Régulier » et « Habitué » sont devenus des fréquences) */
const ANCIEN_DEPART = JSON.stringify([["Déjà venu", 1, "gris"], ["Régulier", 3, "bleu"], ["Habitué", 9, "violet"]]);
/**
 * Les statuts à montrer. La traduction des anciens noms se fait à l'écran, jamais sur le serveur : un iPad resté ouvert
 * sur une version d'avant ne connaît pas le jaune ni l'orange, et la page y tomberait en panne ; et enregistrer un autre
 * cadre des réglages garde la liste telle qu'elle est en base.
 */
export const niveauxActuels = (niveaux: readonly NiveauHabitue[]): readonly NiveauHabitue[] =>
  (JSON.stringify(niveaux.map((n) => [n.nom, n.des, n.couleur])) === ANCIEN_DEPART ? NIVEAUX_DEPART : niveaux);
/** Un client qui n'est pas encore venu */
export const CLIENT_NORMAL = "Client normal";
export const BORNES_NIVEAUX = { niveaux: 8, nom: 40, venues: 1000 };

const lireNom = (v: unknown): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim() : "");

/**
 * Les niveaux saisis, contrôlés sans rien corriger en silence : ce qui ne tient pas debout est refusé avec une phrase à
 * montrer telle quelle. Rendus du plus petit nombre de venues au plus grand.
 */
export function validerNiveaux(brut: unknown): { niveaux: NiveauHabitue[] } | { erreur: string } {
  if (!Array.isArray(brut)) return { erreur: "Les statuts des clients sont illisibles." };
  if (brut.length > BORNES_NIVEAUX.niveaux) return { erreur: `${BORNES_NIVEAUX.niveaux} statuts au plus.` };
  const niveaux: NiveauHabitue[] = [];
  for (const x of brut) {
    const n = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const nom = lireNom(n.nom);
    if (!nom) return { erreur: "Un statut n'a pas de nom." };
    if (nom.length > BORNES_NIVEAUX.nom) return { erreur: `Le nom d'un statut tient en ${BORNES_NIVEAUX.nom} caractères au plus.` };
    if (typeof n.des !== "number" || !Number.isInteger(n.des) || n.des < 1 || n.des > BORNES_NIVEAUX.venues) return { erreur: `« ${nom} » : indiquez à partir de combien de visites, entre 1 et ${BORNES_NIVEAUX.venues}.` };
    if (!TEINTES_NIVEAU.includes(n.couleur as TeinteNiveau)) return { erreur: `« ${nom} » : choisissez une couleur.` };
    if (niveaux.some((v) => cleEtiquette(v.nom) === cleEtiquette(nom))) return { erreur: `Deux statuts s'appellent « ${nom} ».` };
    const meme = niveaux.find((v) => v.des === n.des);
    if (meme) return { erreur: `« ${meme.nom} » et « ${nom} » commencent au même nombre de visites.` };
    niveaux.push({ nom, des: n.des, couleur: n.couleur as TeinteNiveau });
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

export type Visage = "neutre" | "sourire" | "heureux" | "etoiles";
/** Le visage d'un statut, selon son rang : le premier sourit, le dernier a des étoiles dans les yeux, ceux du milieu sont heureux ; neutre avant le premier */
export function visageDuNiveau(niveaux: readonly NiveauHabitue[], niveau: NiveauHabitue | null): Visage {
  if (!niveau) return "neutre";
  const rang = niveaux.filter((n) => n.des < niveau.des).length;
  return rang === 0 ? "sourire" : rang === niveaux.length - 1 ? "etoiles" : "heureux";
}

/** Le nombre de venues du plus haut niveau, qui sert de seuil au filtre « Habitués » ; null tant qu'aucun niveau n'est réglé */
export const dernierNiveau = (niveaux: readonly NiveauHabitue[] | null | undefined): number | null => (niveaux?.length ? Math.max(...niveaux.map((n) => n.des)) : null);
