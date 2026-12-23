/**
 * Mise en forme du planning (style inspiré de Combo, 18/12/2026) : noms complets, écart au contrat,
 * tri des cartes du jour et teintes des cartes. Logique pure, testée.
 */

const PARTICULES = new Set(["de", "du", "des", "d", "la", "le", "les", "von", "van", "di", "da"]);

/** « SOTÈS DU CASTEL » devient « Sotès du Castel » : les noms sont stockés en capitales. */
export function nomPropre(nom: string): string {
  return nom.trim().toLocaleLowerCase("fr").split(/(\s+|-|')/).map((mot, i) => {
    if (!mot || /^(\s+|-|')$/.test(mot)) return mot;
    if (i > 0 && PARTICULES.has(mot)) return mot;
    return mot.charAt(0).toLocaleUpperCase("fr") + mot.slice(1);
  }).join("");
}

export function nomComplet(prenom: string | null | undefined, nom: string | null | undefined): string {
  return [prenom?.trim(), nom ? nomPropre(nom) : ""].filter(Boolean).join(" ") || "Sans nom";
}

export function initiales(prenom: string | null | undefined, nom: string | null | undefined): string {
  return [prenom, nom].map((x) => (x ?? "").trim().charAt(0).toLocaleUpperCase("fr")).join("") || "?";
}

/** Heures d'absence comptées dans la semaine : un jour d'absence vaut le contrat divisé par les jours travaillés. */
export function heuresAbsence(joursAbsents: number, contratHeures: number | null, joursSemaine: number | null): number {
  if (!contratHeures || joursAbsents <= 0) return 0;
  const base = joursSemaine && joursSemaine > 0 ? joursSemaine : 5;
  return Math.round((Math.min(joursAbsents, base) * contratHeures / base) * 100) / 100;
}

export type Ecart = { heures: number; libelle: string; ton: "ok" | "moins" | "plus" };

/** Écart au contrat, comme dans Combo : planifié + absence − contrat. Nul sans contrat. */
export function ecartContrat(planifie: number, absence: number, contratHeures: number | null): Ecart | null {
  if (contratHeures == null) return null;
  const minutes = Math.round((planifie + absence - contratHeures) * 60);
  const abs = Math.abs(minutes);
  const texte = `${Math.floor(abs / 60)} h${abs % 60 ? ` ${String(abs % 60).padStart(2, "0")}` : ""}`;
  if (minutes === 0) return { heures: 0, libelle: "0 h", ton: "ok" };
  return { heures: minutes / 60, libelle: `${minutes > 0 ? "+" : "−"}${texte}`, ton: minutes > 0 ? "plus" : "moins" };
}

export type Tri = "heure" | "nom" | "etiquette";
export const TRIS: { cle: Tri; libelle: string }[] = [
  { cle: "heure", libelle: "Par heure" },
  { cle: "nom", libelle: "De A à Z" },
  { cle: "etiquette", libelle: "Par étiquette" },
];
export const estTri = (v: unknown): v is Tri => v === "heure" || v === "nom" || v === "etiquette";

export type CarteTri = { debut: string; nom: string; etiquette: string | null };

/** Ordre des cartes d'une journée. À égalité, l'heure puis le nom départagent. */
export function trierCartes<T extends CarteTri>(cartes: T[], tri: Tri): T[] {
  const parNom = (a: T, b: T) => a.nom.localeCompare(b.nom, "fr");
  const parHeure = (a: T, b: T) => a.debut.localeCompare(b.debut);
  return [...cartes].sort((a, b) => {
    if (tri === "nom") return parNom(a, b) || parHeure(a, b);
    if (tri === "etiquette") {
      if (!a.etiquette !== !b.etiquette) return a.etiquette ? -1 : 1;
      return (a.etiquette ?? "").localeCompare(b.etiquette ?? "", "fr") || parHeure(a, b) || parNom(a, b);
    }
    return parHeure(a, b) || parNom(a, b);
  });
}

function rvb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Couleur fondue dans le blanc (fond des cartes) : opaque, pour rester lisible sur n'importe quel fond. */
export function teinte(hex: string, part: number): string {
  const c = rvb(hex);
  return c ? `rgb(${c.map((v) => Math.round(v * part + 255 * (1 - part))).join(", ")})` : hex;
}

/** Version sombre de la couleur (pastille d'étiquette au texte blanc). */
export function fonce(hex: string, part = 0.5): string {
  const c = rvb(hex);
  return c ? `rgb(${c.map((v) => Math.round(v * part)).join(", ")})` : hex;
}
