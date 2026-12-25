/**
 * Le tag « fréquence » d'un client (25/12/2026), d'après le document de l'ancien outil remis par Paul : selon les
 * trimestres où il est venu sur les douze derniers mois. Un trimestre est ici une tranche de trois mois comptée à rebours
 * depuis aujourd'hui ; seules les venues d'avant aujourd'hui comptent.
 * L'import de l'ancien outil donne un nombre de visites, pas leurs dates : pour un client importé, on essaie toutes les
 * répartitions possibles des visites non datées, et le tag ne sort que si toutes donnent le même. Seule nuance : quand il
 * ne peut être que « Très régulier » ou « Habitué », c'est « Très régulier », vrai au moins.
 * Du calcul seulement, ni écran ni base (testé dans __tests__/reservationsFrequence.test.ts).
 */
export const FREQUENCES = ["nouveau", "recent", "regulier", "tres_regulier", "habitue", "a_reconquerir", "perdu"] as const;
export type CleFrequence = (typeof FREQUENCES)[number];
export const LIBELLE_FREQUENCE: Record<CleFrequence, string> = {
  nouveau: "Nouveau", recent: "Récent", regulier: "Régulier", tres_regulier: "Très régulier", habitue: "Habitué", a_reconquerir: "À reconquérir", perdu: "Perdu",
};
export const REGLE_FREQUENCE: Record<CleFrequence, string> = {
  nouveau: "Pas encore venu.",
  recent: "Venu pour la première fois dans les 3 derniers mois.",
  regulier: "Venu sur 2 trimestres dans l'année, mais pas dans les 3 derniers mois.",
  tres_regulier: "Venu dans les 3 derniers mois et au moins une autre fois dans l'année, ou sur 3 trimestres mais pas le dernier.",
  habitue: "Venu dans les 3 derniers mois et sur au moins 2 autres trimestres dans l'année.",
  a_reconquerir: "Venu dans l'année, mais pas dans les 3 derniers mois.",
  perdu: "Pas venu depuis plus d'un an.",
};
export const estFrequence = (v: unknown): v is CleFrequence => FREQUENCES.includes(v as CleFrequence);

/** Le même jour, `mois` plus tôt (AAAA-MM-JJ) ; le dernier jour du mois quand il n'existe pas */
export function moisAvant(jour: string, mois: number): string {
  const [a, m, j] = jour.split("-").map(Number), total = a * 12 + (m - 1) - mois, annee = Math.floor(total / 12), rang = total - annee * 12;
  const dernier = new Date(Date.UTC(annee, rang + 1, 0)).getUTCDate();
  return `${annee}-${String(rang + 1).padStart(2, "0")}-${String(Math.min(j, dernier)).padStart(2, "0")}`;
}

/** Le tag d'après le nombre de venues de chaque trimestre (le dernier d'abord) ; `avant` : il est aussi venu il y a plus d'un an. null : cas que la règle ne nomme pas (revenu une fois après plus d'un an). */
function tagDe(t: readonly number[], avant: boolean): CleFrequence | null {
  const autres = t.slice(1).filter((n) => n > 0).length, total = t.reduce((n, x) => n + x, 0);
  if (total === 0) return avant ? "perdu" : "nouveau";
  if (t[0] > 0) return autres >= 2 ? "habitue" : total >= 2 ? "tres_regulier" : avant ? null : "recent";
  return autres >= 3 ? "tres_regulier" : autres === 2 ? "regulier" : "a_reconquerir";
}

export function frequenceClient({ jours, avant = false, importees, importeLe, aujourdhui }: {
  /** Les jours de ses venues notées dans le cahier (au moins celles des douze derniers mois) */
  jours: readonly string[];
  /** Vrai s'il a des venues du cahier plus anciennes, non comprises dans `jours` */
  avant?: boolean;
  /** Ses visites d'avant le cahier, sans date, et le jour où elles ont été reprises (inconnu : aujourd'hui) */
  importees: number | null | undefined; importeLe: string | null | undefined;
  aujourdhui: string;
}): CleFrequence | null {
  // Le début de chaque trimestre, exclu : une venue du trimestre k est après bornes[k] et pas après bornes[k - 1]
  const bornes = [3, 6, 9, 12].map((m) => moisAvant(aujourdhui, m)), connus = [0, 0, 0, 0];
  let ancien = avant;
  for (const j of jours) {
    if (j >= aujourdhui) continue;
    const k = bornes.findIndex((b) => j > b);
    if (k < 0) ancien = true; else connus[k]++;
  }
  const sansDate = Math.max(0, importees ?? 0);
  if (sansDate === 0) return tagDe(connus, ancien);
  const reprise = importeLe ? importeLe.slice(0, 10) : aujourdhui;
  const possibles = new Set<CleFrequence | null>();
  // Une ou deux visites de plus par trimestre suffisent à couvrir tous les cas ; celles qui restent sont plus anciennes
  const essayer = (k: number, t: number[], reste: number) => {
    if (k === 4) { possibles.add(tagDe(t, ancien || reste > 0)); return; }
    const max = bornes[k] < reprise ? Math.min(2, reste) : 0;
    for (let n = 0; n <= max; n++) essayer(k + 1, t.map((x, i) => (i === k ? x + n : x)), reste - n);
  };
  essayer(0, connus, sansDate);
  if (possibles.size === 1) return [...possibles][0];
  return [...possibles].every((p) => p === "tres_regulier" || p === "habitue") ? "tres_regulier" : null;
}
