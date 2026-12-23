/**
 * Cahier de réservations (23/12/2026) : les règles partagées par l'écran et l'API.
 * Pas d'accès à la base ici, seulement du calcul (testé dans __tests__/reservations.test.ts).
 */

export type ServiceResa = "midi" | "soir";
export type StatutResa = "confirmee" | "arrivee" | "annulee" | "no_show";
export type ZoneResa = "salle" | "pergolas" | "jardin";
export type OrigineResa = "telephone" | "sur_place" | "en_ligne" | "autre";

export type Reservation = {
  id: string;
  jour: string;
  /** HH:MM */
  heure: string;
  service: ServiceResa;
  couverts: number;
  nom: string;
  telephone: string | null;
  email: string | null;
  zone: ZoneResa | null;
  table_label: string | null;
  statut: StatutResa;
  origine: OrigineResa;
  notes: string | null;
  client_id: string | null;
};

export const STATUTS: StatutResa[] = ["confirmee", "arrivee", "annulee", "no_show"];
export const LIBELLE_STATUT: Record<StatutResa, string> = { confirmee: "Attendue", arrivee: "Arrivée", annulee: "Annulée", no_show: "Pas venue" };
export const ZONES: ZoneResa[] = ["salle", "pergolas", "jardin"];
export const LIBELLE_ZONE: Record<ZoneResa, string> = { salle: "Salle", pergolas: "Pergolas", jardin: "Jardin" };
export const ORIGINES: OrigineResa[] = ["telephone", "sur_place", "en_ligne", "autre"];
export const LIBELLE_ORIGINE: Record<OrigineResa, string> = { telephone: "Téléphone", sur_place: "Sur place", en_ligne: "En ligne", autre: "Autre" };

/** Horaires de prise de réservation, par service (premier et dernier créneau) */
export const HORAIRES: Record<ServiceResa, { debut: string; fin: string }> = {
  midi: { debut: "12:00", fin: "14:00" },
  soir: { debut: "19:00", fin: "22:00" },
};
/** Un créneau tous les quarts d'heure */
export const PAS_MINUTES = 15;

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
export const estJour = (s: unknown): s is string => typeof s === "string" && JOUR.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`));

/** « 19:30:00 », « 19h30 », « 1930 », « 19 » → « 19:30 » ; null si ce n'est pas une heure */
export function lireHeure(brut: unknown): string | null {
  if (typeof brut !== "string") return null;
  const m = /^\s*(\d{1,2})\s*(?:[:hH.]\s*(\d{2})?|(\d{2}))?(?::\d{2})?\s*$/.exec(brut);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2] ?? m[3] ?? 0);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** Avant 16 h c'est le midi, après c'est le soir */
export const serviceDe = (heure: string): ServiceResa => (Number(heure.slice(0, 2)) < 16 ? "midi" : "soir");

const minutes = (heure: string) => Number(heure.slice(0, 2)) * 60 + Number(heure.slice(3, 5));
const enHeure = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Les créneaux proposés pour un service : 12:00, 12:15, … 14:00 */
export function creneaux(service: ServiceResa): string[] {
  const { debut, fin } = HORAIRES[service];
  const sortie: string[] = [];
  for (let m = minutes(debut); m <= minutes(fin); m += PAS_MINUTES) sortie.push(enHeure(m));
  return sortie;
}

/**
 * Numéro français ramené à une seule écriture (+33612345678) pour reconnaître un client quelle que soit
 * la façon dont il a été saisi : « 06 12 34 56 78 », « 0033 6 12… », « +33 (0)6 12… ». Un numéro étranger
 * garde son indicatif. null si ce n'est pas un numéro exploitable.
 */
export function normaliserTelephone(brut: unknown): string | null {
  if (typeof brut !== "string") return null;
  let s = brut.replace(/\(0\)/g, "").replace(/[^\d+]/g, "");
  if (!s) return null;
  if (s.startsWith("00")) s = `+${s.slice(2)}`;
  if (s.startsWith("+")) {
    const chiffres = s.slice(1).replace(/\D/g, "");
    if (chiffres.startsWith("33")) {
      const reste = chiffres.slice(2).replace(/^0/, "");
      return reste.length === 9 ? `+33${reste}` : null;
    }
    return chiffres.length >= 8 && chiffres.length <= 15 ? `+${chiffres}` : null;
  }
  s = s.replace(/\D/g, "");
  if (s.length === 10 && s.startsWith("0")) return `+33${s.slice(1)}`;
  if (s.length === 9 && !s.startsWith("0")) return `+33${s}`;
  return null;
}

/** +33612345678 → 06 12 34 56 78 ; un numéro étranger reste tel quel */
export function afficherTelephone(tel: string | null | undefined): string {
  if (!tel) return "";
  const m = /^\+33(\d{9})$/.exec(tel);
  if (!m) return tel;
  return `0${m[1]}`.replace(/(\d{2})(?=\d)/g, "$1 ");
}

/** Une réservation annulée ou pas venue ne prend pas de place */
export const compte = (r: Pick<Reservation, "statut">) => r.statut === "confirmee" || r.statut === "arrivee";

export type TotalService = { reservations: number; couverts: number; attendus: number; arrives: number; salle: number; jardin: number };

/** Couverts d'un service : ceux qui comptent, ceux encore attendus, ceux déjà là, et la part au jardin */
export function totalService(liste: Reservation[], service: ServiceResa): TotalService {
  const t: TotalService = { reservations: 0, couverts: 0, attendus: 0, arrives: 0, salle: 0, jardin: 0 };
  for (const r of liste) {
    if (r.service !== service || !compte(r)) continue;
    t.reservations += 1;
    t.couverts += r.couverts;
    if (r.statut === "arrivee") t.arrives += r.couverts; else t.attendus += r.couverts;
    // Les pergolas font partie des 67 places de la salle ; seul le jardin s'ajoute
    if (r.zone === "jardin") t.jardin += r.couverts; else t.salle += r.couverts;
  }
  return t;
}

/** Du plus tôt au plus tard, puis par nom */
export const trier = (liste: Reservation[]): Reservation[] =>
  [...liste].sort((a, b) => a.heure.localeCompare(b.heure) || a.nom.localeCompare(b.nom, "fr"));

/** Lundi de la semaine d'un jour, puis les sept jours */
export function semaineDe(jour: string): string[] {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(d);
    x.setUTCDate(d.getUTCDate() + i);
    return x.toISOString().slice(0, 10);
  });
}

export function decalerJour(jour: string, n: number): string {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type SaisieResa = {
  jour?: unknown; heure?: unknown; couverts?: unknown; nom?: unknown; telephone?: unknown; email?: unknown;
  zone?: unknown; table_label?: unknown; statut?: unknown; origine?: unknown; notes?: unknown;
};

const texte = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const s = v.trim().slice(0, max);
  return s || null;
};

/**
 * Contrôle d'une saisie. `complet` : création (jour, heure, couverts et nom obligatoires) ;
 * sinon seuls les champs présents sont contrôlés (modification, changement de statut).
 * Renvoie les colonnes à écrire, ou un message d'erreur à montrer tel quel.
 */
export function validerSaisie(s: SaisieResa, complet: boolean): { valeurs: Record<string, unknown> } | { erreur: string } {
  const v: Record<string, unknown> = {};
  if (complet || s.jour !== undefined) {
    if (!estJour(s.jour)) return { erreur: "La date n'est pas valide." };
    v.jour = s.jour;
  }
  if (complet || s.heure !== undefined) {
    const h = lireHeure(s.heure);
    if (!h) return { erreur: "L'heure n'est pas valide." };
    v.heure = h;
    v.service = serviceDe(h);
  }
  if (complet || s.couverts !== undefined) {
    const n = Number(s.couverts);
    if (!Number.isInteger(n) || n < 1 || n > 200) return { erreur: "Le nombre de couverts doit être entre 1 et 200." };
    v.couverts = n;
  }
  if (complet || s.nom !== undefined) {
    const nom = texte(s.nom, 120);
    if (!nom) return { erreur: "Le nom est obligatoire." };
    v.nom = nom;
  }
  if (s.telephone !== undefined) {
    const brut = texte(s.telephone, 40);
    const tel = brut ? normaliserTelephone(brut) : null;
    if (brut && !tel) return { erreur: "Le numéro de téléphone n'est pas reconnu." };
    v.telephone = tel;
  }
  if (s.email !== undefined) {
    const email = texte(s.email, 160);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { erreur: "L'adresse e-mail n'est pas valide." };
    v.email = email ? email.toLowerCase() : null;
  }
  if (s.zone !== undefined) {
    if (s.zone !== null && s.zone !== "" && !ZONES.includes(s.zone as ZoneResa)) return { erreur: "La zone n'est pas reconnue." };
    v.zone = s.zone || null;
  }
  if (s.table_label !== undefined) v.table_label = texte(s.table_label, 20);
  if (s.notes !== undefined) v.notes = texte(s.notes, 500);
  if (s.statut !== undefined) {
    if (!STATUTS.includes(s.statut as StatutResa)) return { erreur: "Le statut n'est pas reconnu." };
    v.statut = s.statut;
  }
  if (s.origine !== undefined) {
    if (!ORIGINES.includes(s.origine as OrigineResa)) return { erreur: "L'origine n'est pas reconnue." };
    v.origine = s.origine;
  }
  return { valeurs: v };
}
