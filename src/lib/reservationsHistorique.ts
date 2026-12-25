import { LIBELLE_ORIGINE, LIBELLE_STATUT, LIBELLE_ZONE, type LigneJournalResa, type Reservation, type StatutResa, type ZoneResa } from "@/lib/reservations";
import { LIBELLE_TEINTE, type TeinteEtiquette } from "@/lib/reservationsEtiquettes";
import { cleNom, tablesDe } from "@/lib/reservationsPlan";

/**
 * L'historique d'une réservation (25/12/2026, demande de Paul d'après Zenchef) : les changements notés par la base
 * (table reservation_historique) et les e-mails échangés (reservation_journal), en une seule suite, le plus récent d'abord.
 * Du calcul seulement, ni écran ni base (testé dans __tests__/reservationsHistorique.test.ts).
 */
export type Changement = {
  id: number; fait_le: string; genre: "creation" | "modification"; champs: string[];
  avant: Record<string, unknown>; apres: Record<string, unknown>;
  /** Le prénom de qui l'a fait ; null : personne de l'équipe (le client, ou l'application) */
  qui: string | null;
};
export type EnvoiHistorique = LigneJournalResa & { id: number; contenu: string | null; qui: string | null };
export type ReponseHistorique = {
  /** Faux tant que la base ne garde pas les changements */
  pret: boolean;
  changements: Changement[]; envois: EnvoiHistorique[];
};

const NOMS: Record<string, string> = {
  nom: "Nom modifié", prenom: "Prénom modifié", civilite: "Civilité modifiée", telephone: "Téléphone modifié", email: "Adresse e-mail modifiée", notes: "Note modifiée", etiquettes: "Étiquettes modifiées",
  pris_par: "« Prise par » modifié", jardin_souhaite: "Souhait du jardin modifié",
};
const jourCourt = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : "?");
const QUAND = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** « 24/12 à 12:15 », à l'heure de Paris ; vide si l'horodatage est illisible */
export function quandEnClair(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = Object.fromEntries(QUAND.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month} à ${p.hour}:${p.minute}`;
}

function valeur(champ: string, v: unknown): string {
  if (v == null || v === "") return champ === "table_label" ? "sans table" : champ === "zone" || champ === "zone_souhaitee" ? "sans zone" : "aucune";
  switch (champ) {
    case "statut": return LIBELLE_STATUT[v as StatutResa] ?? String(v);
    case "jour": return jourCourt(v);
    case "heure": return String(v).slice(0, 5);
    case "couverts": return `${String(v)} couvert${Number(v) > 1 ? "s" : ""}`;
    case "zone": case "zone_souhaitee": return LIBELLE_ZONE[v as ZoneResa] ?? String(v);
    case "couleur": return LIBELLE_TEINTE[v as TeinteEtiquette]?.toLowerCase() ?? String(v);
    case "origine": return LIBELLE_ORIGINE[v as Reservation["origine"]] ?? String(v);
    case "option_jusqu_au": return quandEnClair(String(v)) || "?";
    default: return String(v);
  }
}
const TITRES: Record<string, string> = { statut: "État", jour: "Date", heure: "Heure", couverts: "Couverts", zone: "Zone", table_label: "Table", zone_souhaitee: "Zone demandée", couleur: "Couleur", option_jusqu_au: "Option jusqu'au", origine: "Origine" };

export type LigneChangement = { titre: string; /** Absents : le contenu n'est pas gardé, on sait seulement qu'il a changé */ de?: string; vers?: string };
/** Un changement en clair, une ligne par champ : « État : Confirmé, Assis » ; le contenu personnel n'y est jamais */
export function lignesChangement(c: Changement): LigneChangement[] {
  return c.champs.flatMap((champ): LigneChangement[] => (TITRES[champ]
    ? [{ titre: TITRES[champ], de: valeur(champ, c.avant[champ]), vers: valeur(champ, c.apres[champ]) }]
    : NOMS[champ] ? [{ titre: NOMS[champ] }] : []));
}

/** Qui a fait ce changement. Sans nom : le client depuis son lien, sauf la demande de reconfirmation, qui part toute seule. */
export function auteurDe(c: Changement, origine: Reservation["origine"]): string {
  if (c.qui) return c.qui;
  // L'origine du moment de la prise : la changer ensuite dans la fiche ne réécrit pas qui l'a créée
  if (c.genre === "creation") return (c.apres.origine ?? origine) === "en_ligne" ? "Le client, en ligne" : "Équipe";
  return c.apres.statut === "a_reconfirmer" ? "Rappel automatique" : "Le client, depuis son lien";
}

export type Evenement = { cle: string; quand: string } & ({ genre: "changement"; c: Changement } | { genre: "envoi"; e: EnvoiHistorique });
/** Les deux suites en une, le plus récent d'abord. Au même instant, l'e-mail suit le changement qui l'a fait partir. */
export function fil(h: Pick<ReponseHistorique, "changements" | "envois">): Evenement[] {
  const t = (iso: string) => { const n = new Date(iso).getTime(); return Number.isNaN(n) ? 0 : n; };
  return [
    ...h.envois.map((e): Evenement => ({ cle: `e${e.id}`, quand: e.cree_le, genre: "envoi", e })).reverse(),
    ...h.changements.map((c): Evenement => ({ cle: `c${c.id}`, quand: c.fait_le, genre: "changement", c })).reverse(),
  ].sort((a, b) => t(b.quand) - t(a.quand));
}

export type Reprise = { id: number } & ({ quoi: "statut"; vers: StatutResa } | { quoi: "table"; table_label: string | null; zone: ZoneResa | null });
/**
 * Le seul changement qu'on peut défaire d'un appui : le dernier, fait par l'équipe, qui ne touche que l'état ou que la
 * table, et si la réservation porte toujours ce qu'il a écrit. Le reste (date, heure, couverts) se corrige dans la fiche,
 * qui vérifie les places. Une demande confirmée a écrit au client : elle ne se défait pas ici.
 * `tables` : les noms des tables du plan d'aujourd'hui. Une table renommée ou retirée depuis ne se propose pas.
 */
export function reprisePossible(changements: readonly Changement[], r: Pick<Reservation, "statut" | "table_label" | "zone">, tables?: ReadonlySet<string>): Reprise | null {
  const c = changements[changements.length - 1];
  if (!c || c.genre !== "modification" || !c.qui || c.champs.length === 0) return null;
  if (c.champs.length === 1 && c.champs[0] === "statut") {
    const vers = c.avant.statut as StatutResa;
    return LIBELLE_STATUT[vers] && vers !== "en_attente" && c.apres.statut === r.statut ? { id: c.id, quoi: "statut", vers } : null;
  }
  if (c.champs.includes("table_label") && c.champs.every((x) => x === "table_label" || x === "zone")) {
    if (tables && tablesDe(c.avant.table_label as string | null).some((n) => !tables.has(cleNom(n)))) return null;
    const zoneTouchee = c.champs.includes("zone");
    if ((c.apres.table_label ?? null) !== (r.table_label ?? null) || (zoneTouchee && (c.apres.zone ?? null) !== (r.zone ?? null))) return null;
    return { id: c.id, quoi: "table", table_label: (c.avant.table_label as string | null) ?? null, zone: zoneTouchee ? ((c.avant.zone as ZoneResa | null) ?? null) : r.zone ?? null };
  }
  return null;
}
