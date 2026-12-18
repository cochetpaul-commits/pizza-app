/**
 * Recopie du planning Combo dans le planning de l'appli (18/12/2026). Tant que Combo reste la référence,
 * ses shifts sont recopiés tels quels (horaires prévus, horaires réels validés, étiquette) pour comparer
 * les compteurs des deux outils avant la bascule. Logique pure, testée ; l'accès à Combo et à la base est
 * dans src/lib/combo/miroirPlanning.ts.
 */

export type ShiftCombo = {
  id?: string | null;
  contract_id?: string | null;
  starts_at: string;
  ends_at: string;
  break_duration: number | null;
  note?: string | null;
  firstname: string;
  lastname: string;
  employee_number?: string | null;
  team_name?: string | null;
  label_name?: string | null;
  date?: string;
  real_starts_at?: string | null;
  real_ends_at?: string | null;
  real_break_duration?: number | null;
};

export type EmployeMiroir = { id: string; prenom: string; nom: string; matricule: string | null; combo_contract_id: string | null };

export type LigneMiroir = {
  combo_id: string;
  employe_id: string;
  date: string;
  heure_debut: string;
  heure_fin: string;
  pause_minutes: number;
  note: string | null;
  statut: "publié" | "validé";
  heures_reelles_debut: string | null;
  heures_reelles_fin: string | null;
  pause_reelle_minutes: number | null;
  /** Nom de l'étiquette Combo, sans émoji (« Chaud », « Salle O. ») */
  etiquette: string | null;
  equipe: string | null;
};

const paris = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false });
const jourParis = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" });

/** Heure de Paris d'un horodatage Combo, au format de la base (« 18:00:00 »). */
export function heureParis(iso: string): string {
  const [h, m] = paris.format(new Date(iso)).split(":");
  return `${h === "24" ? "00" : h}:${m}:00`;
}

/** « Chaud 🍝 » devient « Chaud » ; une étiquette faite seulement d'émojis donne null. */
export function nomEtiquette(label: string | null | undefined): string | null {
  const net = (label ?? "").replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D]/gu, "").replace(/\s+/g, " ").trim();
  return net || null;
}

const norm = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[-']/g, " ").replace(/\s+/g, " ").trim();

/** La fiche de l'appli qui correspond au shift Combo : contrat Combo, puis matricule, puis prénom et nom. */
export function trouverEmploye(c: Pick<ShiftCombo, "contract_id" | "employee_number" | "firstname" | "lastname">, emps: EmployeMiroir[]): string | null {
  if (c.contract_id) { const e = emps.find((x) => x.combo_contract_id === c.contract_id); if (e) return e.id; }
  if (c.employee_number) { const e = emps.find((x) => x.matricule && x.matricule === c.employee_number); if (e) return e.id; }
  const e = emps.find((x) => norm(x.prenom) === norm(c.firstname) && norm(x.nom) === norm(c.lastname));
  return e?.id ?? null;
}

export const cleCombo = (c: ShiftCombo) => c.id || `${c.contract_id ?? `${c.firstname} ${c.lastname}`}|${c.starts_at}`;

/**
 * Le shift de l'appli pour un shift Combo. Un service passé est « validé » et porte ses horaires réels
 * (ceux que le responsable a validés dans Combo) ; un service du jour ou à venir est « publié ».
 */
export function versLigne(c: ShiftCombo, employeId: string, aujourdhui: string): LigneMiroir {
  const date = c.date ?? jourParis.format(new Date(c.starts_at));
  const passe = date < aujourdhui;
  const reel = passe && !!c.real_starts_at && !!c.real_ends_at;
  return {
    combo_id: cleCombo(c),
    employe_id: employeId,
    date,
    heure_debut: heureParis(c.starts_at),
    heure_fin: heureParis(c.ends_at),
    pause_minutes: Number(c.break_duration) || 0,
    note: (c.note ?? "").trim() || null,
    statut: passe ? "validé" : "publié",
    heures_reelles_debut: reel ? heureParis(c.real_starts_at!) : null,
    heures_reelles_fin: reel ? heureParis(c.real_ends_at!) : null,
    pause_reelle_minutes: reel ? Number(c.real_break_duration ?? c.break_duration) || 0 : null,
    etiquette: nomEtiquette(c.label_name),
    equipe: (c.team_name ?? "").trim() || null,
  };
}

export type ShiftExistant = {
  id: string; combo_id: string | null; employe_id: string; poste_id: string | null; date: string; heure_debut: string; heure_fin: string;
  pause_minutes: number | null; note: string | null; statut: string | null;
  heures_reelles_debut: string | null; heures_reelles_fin: string | null; pause_reelle_minutes: number | null;
};
export type ValeursMiroir = Omit<LigneMiroir, "etiquette" | "equipe"> & { poste_id: string | null };

const hms = (t: string | null) => (t ? (t.length === 5 ? `${t}:00` : t.slice(0, 8)) : null);

/** Ce qu'il faut écrire pour que les shifts recopiés collent à Combo : ajouts, corrections, retraits. */
export function planMiroir(lignes: ValeursMiroir[], existants: ShiftExistant[]): { insertions: ValeursMiroir[]; misesAJour: { id: string; valeurs: ValeursMiroir }[]; suppressions: string[] } {
  const parCle = new Map(existants.filter((e) => e.combo_id).map((e) => [e.combo_id as string, e]));
  const vus = new Set<string>();
  const insertions: ValeursMiroir[] = [];
  const misesAJour: { id: string; valeurs: ValeursMiroir }[] = [];
  for (const l of lignes) {
    if (vus.has(l.combo_id)) continue;
    vus.add(l.combo_id);
    const e = parCle.get(l.combo_id);
    if (!e) { insertions.push(l); continue; }
    // Combo ne porte pas d'heures réelles pour ce service : on garde celles pointées dans l'appli (badgeuse, 18/12/2026)
    const garde = l.heures_reelles_debut == null && e.heures_reelles_debut != null;
    const cible: ValeursMiroir = garde ? { ...l, heures_reelles_debut: hms(e.heures_reelles_debut), heures_reelles_fin: hms(e.heures_reelles_fin), pause_reelle_minutes: e.pause_reelle_minutes ?? null } : l;
    const pareil = e.employe_id === cible.employe_id && e.poste_id === cible.poste_id && e.date === cible.date && hms(e.heure_debut) === cible.heure_debut && hms(e.heure_fin) === cible.heure_fin
      && (e.pause_minutes ?? 0) === cible.pause_minutes && (e.note ?? null) === cible.note && e.statut === cible.statut
      && hms(e.heures_reelles_debut) === cible.heures_reelles_debut && hms(e.heures_reelles_fin) === cible.heures_reelles_fin && (e.pause_reelle_minutes ?? null) === cible.pause_reelle_minutes;
    if (!pareil) misesAJour.push({ id: e.id, valeurs: cible });
  }
  const suppressions = existants.filter((e) => e.combo_id && !vus.has(e.combo_id)).map((e) => e.id);
  return { insertions, misesAJour, suppressions };
}
