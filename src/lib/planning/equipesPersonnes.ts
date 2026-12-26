/**
 * Équipe d'une personne dans un établissement (26/12/2026). Une fiche n'a qu'un métier, donc qu'une équipe ; une
 * personne rattachée à plusieurs établissements (un administrateur, par exemple) se voit choisir son équipe dans
 * chacun, depuis la configuration du planning. Le choix est rangé par établissement dans `etablissement_params`.
 */
export const CLE_EQUIPES_PERSONNES = "planning_equipes_personnes";

/** identifiant de la personne → nom de l'équipe choisie dans cet établissement */
export type EquipesPersonnes = Record<string, string>;

export function normaliserEquipesPersonnes(v: unknown): EquipesPersonnes {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter((x): x is [string, string] => typeof x[1] === "string" && x[1].trim() !== "").map(([k, e]) => [k, e.trim()]));
}

export type PersonneEquipe = { id: string; /** équipe du métier, si ce métier est de cet établissement */ equipeMetier: string | null; equipesAccess: string[] | null };

/** L'équipe « selon la fiche » : celle du métier d'ici, sinon la première équipe de la fiche qui existe ici, sinon la première tout court. */
export function equipeSelonFiche(p: PersonneEquipe, equipesEtab: string[]): string | null {
  return p.equipeMetier ?? p.equipesAccess?.find((e) => equipesEtab.includes(e)) ?? p.equipesAccess?.[0] ?? null;
}

/** L'équipe retenue : celle choisie pour cet établissement si elle existe encore, sinon celle de la fiche. */
export function equipeDansEtablissement(p: PersonneEquipe, choisies: EquipesPersonnes, equipesEtab: string[]): string | null {
  const choisie = choisies[p.id];
  return choisie && equipesEtab.includes(choisie) ? choisie : equipeSelonFiche(p, equipesEtab);
}

/** Fond hachuré d'un service fait dans un autre établissement, dans la couleur de l'équipe de là-bas. */
export const hachures = (couleur: string) => `repeating-linear-gradient(135deg, ${couleur}59 0 5px, ${couleur}1f 5px 10px)`;
