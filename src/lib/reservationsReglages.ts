import { CONTACT_REFUSE, DUREE_MAX_MOIS, DUREE_MIN_MOIS, DUREE_REFUSEE, type DonneesClients } from "@/lib/reservationsDonnees";
import { LIEN_MANQUANT, LIEN_REFUSE, lireLienAvis, type SuitesVisite } from "@/lib/reservationsSuites";
import {
  CADRES_REGLAGES, DUREES_DEFAUT, PLAFOND, afficherTelephone, creneaux, estJourMois, lireHeure, normaliserTelephone, verifierFermetures,
  type CadreReglages, type Capacites, type EtatZone, type ExceptionResa, type Fermeture, type Obligatoires, type PositionJardin,
  type ReglageCreneau, type ReglagesResa, type ServiceResa, type TypePluie, type ZoneResa,
  type StatutResa,
} from "@/lib/reservations";
import { niveauxActuels, validerNiveaux, type NiveauHabitue, type TeinteNiveau } from "@/lib/reservationsNiveaux";
import { validerHeuresTables, type RegleHeures } from "@/lib/reservationsHeures";

/**
 * La page des réglages du cahier (/reservations/reglages) : des sous-menus par sujet (SUJETS_REGLAGES), et dans chacun
 * un ou plusieurs cadres, chacun enregistré seul.
 * Ici, sans React : ce que chaque cadre tient en cours de saisie (son « brouillon »), ce qui ne tient pas debout,
 * et ce que son bouton envoie. Un cadre n'envoie QUE ses champs : le serveur garde tout le reste
 * (PUT /api/reservations/reglages).
 */
const SERVICES: ServiceResa[] = ["midi", "soir"];
const LIBELLE: Record<ServiceResa, string> = { midi: "Midi", soir: "Soir" };
const nombre = (v: number | null) => (v == null ? "" : String(v));
const entier = (v: string) => /^\d+$/.test(v.trim());
const ouNul = (v: string) => (v.trim() ? Number(v) : null);

/** Un créneau en cours de saisie : les champs chiffrés restent du texte tant qu'on tape */
export type SaisieCreneau = { enLigne: boolean; maxResa: string; maxCouverts: string; durees: (number | null)[] };
export const CRENEAU_VIDE: SaisieCreneau = { enLigne: true, maxResa: "", maxCouverts: "", durees: DUREES_DEFAUT.map(() => null) };
const creneauEnSaisie = (c: ReglageCreneau): SaisieCreneau => ({ enLigne: c.enLigne, maxResa: nombre(c.maxResa), maxCouverts: nombre(c.maxCouverts), durees: c.durees });
const saisieDesCreneaux = (m: Record<string, ReglageCreneau>) => Object.fromEntries(Object.entries(m).map(([h, c]) => [h, creneauEnSaisie(c)]));
/** Un créneau qui ne change rien à la règle du service : il ne s'envoie pas et ne compte pas comme un changement */
const sansEffet = (c: SaisieCreneau) => c.enLigne && !c.maxResa.trim() && !c.maxCouverts.trim() && c.durees.every((d) => d == null);
/** Une exception en cours de saisie */
export type SaisieException = { du: string; au: string; service: ServiceResa; ferme: boolean; debut: string; fin: string; max: string; motif: string };
export const EXCEPTION_VIDE: SaisieException = { du: "", au: "", service: "soir", ferme: false, debut: "", fin: "", max: "", motif: "" };
const exceptionEnSaisie = (e: ExceptionResa): SaisieException => ({ du: e.du, au: e.au, service: e.service, ferme: e.ferme, debut: e.debut ?? "", fin: e.fin ?? "", max: nombre(e.maxParCreneau), motif: e.motif });
/** Une fermeture qu'on ajoute : la journée entière, tant qu'on ne choisit pas un autre service */
export const FERMETURE_VIDE: Required<Fermeture> = { du: "", duService: "midi", au: "", auService: "soir", motif: "" };
/** Changer un bout d'une fermeture : l'autre suit quand elle finirait sinon avant de commencer */
export function changerFermeture(f: Fermeture, maj: Partial<Fermeture>): Fermeture {
  const x = { ...f, ...maj };
  if (x.du && (!x.au || x.au < x.du)) { if (maj.au !== undefined && maj.du === undefined) return x; x.au = x.du; }
  if (x.du && x.du === x.au && x.duService === "soir" && x.auService === "midi") { if (maj.auService !== undefined && maj.duService === undefined) x.duService = "midi"; else x.auService = "soir"; }
  return x;
}
/** Un niveau d'habitués en cours de saisie : le nombre de venues reste du texte tant qu'on tape */
export type SaisieNiveau = { nom: string; des: string; couleur: TeinteNiveau };
export const NIVEAU_VIDE: SaisieNiveau = { nom: "", des: "", couleur: "gris" };
const niveauxSaisis = (l: SaisieNiveau[]) => l.map((n) => ({ nom: n.nom, des: entier(n.des) ? Number(n.des) : null, couleur: n.couleur }));

export type Brouillons = {
  heures: { horaires: ReglagesResa["horaires"] };
  ouverture: { ouverture: ReglagesResa["ouverture"] };
  ecart: { pas: number; maxParCreneau: string };
  durees: { durees: number[] };
  "par-creneau": { parCreneau: Record<ServiceResa, Record<string, SaisieCreneau>> };
  capacites: { salle: string; pergolas: string; jardin: string };
  jardin: { position: PositionJardin; saisonDu: string; saisonAu: string; pluieActive: boolean; typesPluie: TypePluie[] };
  zones: { zones: Record<ServiceResa, Record<ZoneResa, EtatZone>> };
  prise: { obligatoires: Obligatoires; maxParReservation: string; groupeMax: string; retard: string };
  "exceptions-service": { exceptions: SaisieException[] };
  fermetures: { fermetures: Fermeture[] };
  "regles-en-ligne": { ouvert: boolean; confirmationAuto: string; avanceMax: string; delai: string };
  emails: { emails: boolean; rappel: boolean };
  telephone: { tel: string };
  habitues: { niveaux: SaisieNiveau[] };
  "ordre-zones": { ordreZones: ZoneResa[] };
  "deuxieme-service": { regrouper: boolean };
  "heures-tables": { regles: RegleHeures[] };
  raccourcis: { etats: StatutResa[] };
  suites: SuitesVisite;
  /** La durée se saisit en années entières */
  donnees: Omit<DonneesClients, "dureeMois"> & { ans: string };
};
/** Les réglages enregistrés et les places : ce que les cadres lisent des autres cadres vient toujours d'ici, jamais d'un brouillon voisin */
export type ContexteReglages = { reglages: ReglagesResa; capacites: Capacites };

/** Chaque cadre tel qu'il est enregistré : le point de départ de la saisie, et ce à quoi on la compare */
export function brouillonsDe({ reglages: r, capacites: c }: ContexteReglages): Brouillons {
  return {
    heures: { horaires: r.horaires },
    ouverture: { ouverture: r.ouverture },
    ecart: { pas: r.pas, maxParCreneau: nombre(r.maxParCreneau) },
    durees: { durees: r.durees },
    "par-creneau": { parCreneau: { midi: saisieDesCreneaux(r.creneaux.midi), soir: saisieDesCreneaux(r.creneaux.soir) } },
    capacites: { salle: nombre(c.salle), pergolas: nombre(c.pergolas), jardin: nombre(c.jardin) },
    // La saison du jardin : un jour et un mois de chaque côté, sans année. Vide tant que le restaurateur ne l'a pas saisie.
    jardin: { position: r.jardin.position, saisonDu: r.jardin.saison?.du ?? "", saisonAu: r.jardin.saison?.au ?? "", pluieActive: r.jardin.pluie.actif, typesPluie: r.jardin.pluie.types },
    zones: { zones: r.enLigne.zones },
    prise: { obligatoires: r.obligatoires, maxParReservation: nombre(r.maxParReservation), groupeMax: nombre(r.groupeMax), retard: nombre(r.retardMinutes) },
    "exceptions-service": { exceptions: r.exceptions.map(exceptionEnSaisie) },
    fermetures: { fermetures: r.fermetures },
    "regles-en-ligne": { ouvert: r.enLigne.ouvert, confirmationAuto: nombre(r.enLigne.confirmationAuto), avanceMax: String(r.enLigne.avanceMaxJours), delai: String(r.enLigne.delaiMinutes) },
    emails: { emails: r.enLigne.emails, rappel: r.enLigne.rappel === true },
    // Le téléphone du restaurant, écrit comme on le lit (« 02 99 … ») ; il est enregistré sous une seule écriture
    telephone: { tel: afficherTelephone(r.telephoneRestaurant) },
    habitues: { niveaux: niveauxActuels(r.habitues).map((n: NiveauHabitue) => ({ nom: n.nom, des: String(n.des), couleur: n.couleur })) },
    "ordre-zones": { ordreZones: r.ordreZones },
    "deuxieme-service": { regrouper: r.regrouperServices },
    "heures-tables": { regles: r.heuresTables },
    raccourcis: { etats: r.raccourcis },
    suites: r.suites,
    donnees: { responsable: r.donnees.responsable, contact: r.donnees.contact, purge: r.donnees.purge, ans: String(Math.round(r.donnees.dureeMois / 12)) },
  };
}

/** Les créneaux que donnent des horaires et un écart ; aucun si les horaires ne tiennent pas debout */
export function listeCreneaux(s: ServiceResa, horaires: ReglagesResa["horaires"], pas: number, r: ReglagesResa): string[] {
  const debut = lireHeure(horaires[s].debut), fin = lireHeure(horaires[s].fin);
  if (!debut || !fin || debut > fin) return [];
  return creneaux(s, { ...r, horaires: { ...r.horaires, [s]: { debut, fin } }, pas });
}

/** Les créneaux proposés par service, d'après les horaires et l'écart enregistrés : les seuls que le cadre « Créneau par créneau » montre et envoie */
export type CreneauxProposes = Record<ServiceResa, string[]>;
export const creneauxProposes = (r: ReglagesResa): CreneauxProposes => ({ midi: listeCreneaux("midi", r.horaires, r.pas, r), soir: listeCreneaux("soir", r.horaires, r.pas, r) });

/** Les réglages créneau par créneau qui comptent, dans un ordre fixe : toucher un créneau puis le remettre comme avant n'est pas un changement */
const creneauxUtiles = (m: Record<string, SaisieCreneau>, proposes?: string[]) => Object.keys(m).sort().filter((h) => !sansEffet(m[h]) && (!proposes || proposes.includes(h))).map((h) => [h, m[h]]);
/**
 * Le brouillon d'un cadre dit-il la même chose que ce qui est enregistré ? Avec `proposes`, « Créneau par créneau »
 * n'est comparé que sur les créneaux encore proposés : une saisie sur un créneau qui ne l'est plus n'est ni à
 * l'écran ni envoyée, elle ne compte donc pas comme un changement en attente.
 */
export function memeBrouillon<C extends CadreReglages>(cadre: C, a: Brouillons[C], b: Brouillons[C], proposes?: CreneauxProposes): boolean {
  const plat = (x: Brouillons[C]): unknown => {
    if (cadre !== "par-creneau") return x;
    const c = x as Brouillons["par-creneau"];
    return [creneauxUtiles(c.parCreneau.midi, proposes?.midi), creneauxUtiles(c.parCreneau.soir, proposes?.soir)];
  };
  return JSON.stringify(plat(a)) === JSON.stringify(plat(b));
}

/**
 * La saisie en cours de la page : le brouillon de chaque cadre touché, et pour chacun la date de dernière
 * modification du cadre lue quand ce brouillon a commencé (`vus` ; null : cadre jamais modifié). C'est cette date,
 * et non celle des réglages relus depuis, que le serveur compare : un brouillon ancien ne passe pas par-dessus
 * ce qu'un autre poste a enregistré entre-temps.
 */
export type SaisieReglages = { brouillons: Partial<Brouillons>; vus: Partial<Record<CadreReglages, string | null>> };
export const SAISIE_VIDE: SaisieReglages = { brouillons: {}, vus: {} };

/** Abandonner la saisie d'un cadre : il montre à nouveau ce qui est enregistré */
export function retirerBrouillon(s: SaisieReglages, cadre: CadreReglages): SaisieReglages {
  return { brouillons: { ...s.brouillons, [cadre]: undefined }, vus: { ...s.vus, [cadre]: undefined } };
}

/**
 * Une frappe dans un cadre. Une saisie redevenue égale à ce qui est enregistré n'est pas gardée : elle ne peut pas
 * revenir plus tard comme un changement en attente. Une saisie qui commence (ou qui repart d'un cadre affiché tel
 * qu'il est enregistré) prend la date de modification lue à ce moment-là ; une saisie déjà en cours garde la sienne.
 */
export function poserBrouillon<C extends CadreReglages>(s: SaisieReglages, cadre: C, v: Brouillons[C], base: Brouillons, modifs: ReglagesResa["modifs"] | undefined, proposes?: CreneauxProposes): SaisieReglages {
  if (memeBrouillon(cadre, v, base[cadre], proposes)) return retirerBrouillon(s, cadre);
  const actuel = s.brouillons[cadre] as Brouillons[C] | undefined;
  const commence = actuel === undefined || s.vus[cadre] === undefined || memeBrouillon(cadre, actuel, base[cadre], proposes);
  return { brouillons: { ...s.brouillons, [cadre]: v }, vus: commence ? { ...s.vus, [cadre]: modifs?.[cadre]?.le ?? null } : s.vus };
}

/**
 * Le cadre vient d'être enregistré avec `envoye`. Rien n'a été tapé depuis : la saisie est finie. Sinon ce qui a été
 * tapé pendant l'envoi reste à enregistrer, par-dessus ce qui vient de l'être (sa date devient la référence).
 * `dates` : les cadres que cet enregistrement a datés, avec leur date d'avant (réponse du serveur). Il peut en dater
 * d'autres que le sien : changer les horaires ou l'écart retire les réglages des créneaux qui ne sont plus proposés,
 * et « Créneau par créneau » prend alors la date du jour. Une saisie en attente dans un de ces cadres, commencée sur
 * la date d'avant, suit la nouvelle : c'est le même poste qui vient de le changer, son prochain enregistrement n'est
 * pas refusé. Commencée sur une autre date (un autre poste était passé avant), elle garde la sienne et sera refusée.
 */
export function apresEnregistrement<C extends CadreReglages>(s: SaisieReglages, cadre: C, envoye: Brouillons[C], modifs: ReglagesResa["modifs"] | undefined, dates?: DatesAvant): SaisieReglages {
  const vus = { ...s.vus };
  for (const autre of CADRES_REGLAGES) {
    const avant = dates?.[autre];
    if (autre === cadre || avant === undefined || s.brouillons[autre] === undefined || vus[autre] === undefined || vus[autre] !== avant) continue;
    vus[autre] = modifs?.[autre]?.le ?? null;
  }
  const suite: SaisieReglages = { brouillons: s.brouillons, vus };
  if (s.brouillons[cadre] === undefined) return suite;
  if (s.brouillons[cadre] === envoye) return retirerBrouillon(suite, cadre);
  return { ...suite, vus: { ...vus, [cadre]: modifs?.[cadre]?.le ?? null } };
}
/** Pour chaque cadre qu'un enregistrement a daté : sa date de modification d'avant (null : jamais modifié). Rendu par le PUT. */
export type DatesAvant = Partial<Record<CadreReglages, string | null>>;

/**
 * La saisie en attente est aussi gardée dans l'onglet (sessionStorage, une clé par établissement) : sortir de la page
 * par le bouton Précédent, que la question de sortie ne voit pas, ne la perd pas. Elle est relue en revenant sur la
 * page, avec ses dates `vus` : le serveur refuse toujours un cadre changé ailleurs entre-temps.
 */
export const cleSaisieGardee = (etabId: string) => `reglages-cahier:saisie:${etabId}`;
/**
 * L'ordre des tables en cours de saisie, gardé à part : il s'enregistre avec les plans de salle. Il n'est repris que si
 * les plans sont toujours ceux d'où il est parti (`version` null : jamais enregistrés).
 */
export const cleOrdreGarde = (etabId: string) => `${cleSaisieGardee(etabId)}:ordre`;
export const texteOrdre = (liste: string[], version: string | null): string => JSON.stringify({ liste, version });
export function reprendreOrdre(texte: string | null | undefined, version: string | null): string[] | null {
  let lu: unknown = null;
  try { lu = texte ? JSON.parse(texte) : null; } catch { return null; }
  if (!lu || typeof lu !== "object") return null;
  const o = lu as { liste?: unknown; version?: unknown };
  return o.version === version && Array.isArray(o.liste) && o.liste.every((c) => typeof c === "string") ? o.liste : null;
}
/** Le texte à garder ; null quand il n'y a aucune saisie (la clé est alors retirée) */
export function texteSaisie(s: SaisieReglages): string | null {
  const cadres = CADRES_REGLAGES.filter((c) => s.brouillons[c] !== undefined && s.vus[c] !== undefined);
  if (cadres.length === 0) return null;
  return JSON.stringify({ v: 1, brouillons: Object.fromEntries(cadres.map((c) => [c, s.brouillons[c]])), vus: Object.fromEntries(cadres.map((c) => [c, s.vus[c]])) });
}
/** Deux valeurs ont-elles la même forme (mêmes champs, mêmes types) ? Les listes et les tables par heure ne sont pas comparées ligne à ligne. */
const memeForme = (a: unknown, modele: unknown): boolean => {
  if (Array.isArray(modele)) return Array.isArray(a);
  if (modele === null || typeof modele !== "object") return typeof a === typeof modele;
  if (a === null || typeof a !== "object" || Array.isArray(a)) return false;
  return Object.keys(modele).every((k) => k in a && memeForme((a as Record<string, unknown>)[k], (modele as Record<string, unknown>)[k]));
};
/** Une table de créneaux relue : chaque ligne doit avoir la forme d'un créneau en saisie */
const creneauxLisibles = (m: unknown): boolean => m !== null && typeof m === "object" && !Array.isArray(m) && Object.values(m).every((c) => memeForme(c, CRENEAU_VIDE));
/** Une règle d'heures relue, même à moitié remplie : assez formée pour être montrée */
const regleLisible = (r: unknown): boolean => {
  const x = (r ?? {}) as Partial<RegleHeures>, textes = (l: unknown) => Array.isArray(l) && l.every((t) => typeof t === "string");
  return (x.zone === null || ["salle", "pergolas", "jardin"].includes(x.zone as string)) && textes(x.tables) && SERVICES.includes(x.service as ServiceResa)
    && Array.isArray(x.jours) && x.jours.every((j) => typeof j === "number") && Array.isArray(x.plages) && x.plages.every((p) => memeForme(p, { debut: "", fin: "" }));
};
/**
 * La saisie gardée, relue. Tout ce qui n'est pas sûr est laissé : texte illisible, cadre inconnu, brouillon qui n'a
 * plus la forme d'aujourd'hui (gardé par une version d'avant), date manquante, saisie égale à ce qui est enregistré.
 */
export function reprendreSaisie(texte: string | null | undefined, base: Brouillons, proposes?: CreneauxProposes): SaisieReglages {
  let lu: unknown = null;
  try { lu = texte ? JSON.parse(texte) : null; } catch { return SAISIE_VIDE; }
  if (!lu || typeof lu !== "object") return SAISIE_VIDE;
  const { v, brouillons, vus } = lu as { v?: unknown; brouillons?: unknown; vus?: unknown };
  if (v !== 1 || !brouillons || typeof brouillons !== "object" || !vus || typeof vus !== "object") return SAISIE_VIDE;
  const sortie: SaisieReglages = { brouillons: {}, vus: {} };
  for (const c of CADRES_REGLAGES) {
    const b = (brouillons as Record<string, unknown>)[c], vu = (vus as Record<string, unknown>)[c];
    if (b === undefined || !(typeof vu === "string" || vu === null) || !memeForme(b, base[c])) continue;
    if (c === "par-creneau" && !SERVICES.every((s) => creneauxLisibles((b as Brouillons["par-creneau"]).parCreneau[s]))) continue;
    if (c === "exceptions-service" && !(b as Brouillons["exceptions-service"]).exceptions.every((e) => memeForme(e, EXCEPTION_VIDE))) continue;
    if (c === "habitues" && !(b as Brouillons["habitues"]).niveaux.every((n) => memeForme(n, NIVEAU_VIDE))) continue;
    if (c === "heures-tables" && !(b as Brouillons["heures-tables"]).regles.every(regleLisible)) continue;
    // Une saisie gardée avant que les fermetures aient leurs services : elle ne dit pas lesquels, elle n'est pas reprise
    if (c === "fermetures" && !(b as Brouillons["fermetures"]).fermetures.every((f) => memeForme(f, FERMETURE_VIDE))) continue;
    if (memeBrouillon(c, b as Brouillons[typeof c], base[c], proposes)) continue;
    (sortie.brouillons as Record<string, unknown>)[c] = b;
    sortie.vus[c] = vu;
  }
  return sortie;
}

/**
 * Ce qui ne tient pas debout dans un cadre est dit avant l'envoi : le serveur, lui, remettrait la valeur de départ
 * sans prévenir. null : le cadre peut partir.
 */
const CONTROLES: { [C in CadreReglages]: (b: Brouillons[C], ctx: ContexteReglages) => string | null } = {
  heures: (b) => {
    for (const s of SERVICES) {
      const debut = lireHeure(b.horaires[s].debut), fin = lireHeure(b.horaires[s].fin);
      if (!debut || !fin) return `Les horaires du ${LIBELLE[s].toLowerCase()} ne sont pas complets.`;
      if (debut > fin) return `Le ${LIBELLE[s].toLowerCase()} finit avant de commencer.`;
      if (s === "midi" && fin >= "16:00") return "Le dernier créneau du midi doit être avant 16 h.";
      if (s === "soir" && debut < "16:00") return "Le premier créneau du soir doit être à partir de 16 h.";
    }
    return null;
  },
  ouverture: () => null,
  ecart: (b) => {
    const v = b.maxParCreneau;
    if (v.trim() && (!entier(v) || Number(v) < 1 || Number(v) > PLAFOND.maxParCreneau)) return `Couverts par créneau : un nombre entier entre 1 et ${PLAFOND.maxParCreneau}.`;
    return null;
  },
  durees: () => null,
  "par-creneau": (b, { reglages }) => {
    // Seulement les créneaux encore à l'écran : ce sont les seuls qui partent
    for (const s of SERVICES) for (const h of listeCreneaux(s, reglages.horaires, reglages.pas, reglages)) {
      const c = b.parCreneau[s][h];
      if (!c) continue;
      for (const [libelle, x, max] of [["par réservation", c.maxResa, 200], ["au total", c.maxCouverts, PLAFOND.maxParCreneau]] as const) {
        if (x.trim() && (!entier(x) || Number(x) < 1 || Number(x) > max)) return `Créneau de ${h} : couverts ${libelle} entre 1 et ${max}, ou vide.`;
      }
    }
    return null;
  },
  capacites: (b, { capacites }) => {
    for (const [libelle, v] of [["Places en salle", b.salle], ["Places sous les pergolas", b.pergolas], ["Places au jardin", b.jardin]] as const) {
      if (v.trim() && (!entier(v) || Number(v) < 1 || Number(v) > PLAFOND.places)) return `${libelle} : un nombre entier entre 1 et ${PLAFOND.places}.`;
    }
    // Les places servent aussi au taux de remplissage des analyses : elles se changent, elles ne s'effacent pas d'ici
    if (capacites.salle != null && !b.salle.trim()) return "Indiquez le nombre de places en salle.";
    if (capacites.jardin != null && !b.jardin.trim()) return "Indiquez le nombre de places au jardin.";
    if (b.pergolas.trim() && !b.salle.trim()) return "Indiquez aussi les places en salle, sans celles des pergolas.";
    return null;
  },
  jardin: (b) => {
    if (b.position === "saison" && !(estJourMois(b.saisonDu) && estJourMois(b.saisonAu))) return "Jardin selon la saison : indiquez le premier et le dernier jour de la saison.";
    // Jardin fermé : la case de la pluie et ses quatre temps ne sont pas à l'écran, on ne demande donc rien à cocher
    if (b.position !== "ferme" && b.pluieActive && b.typesPluie.length === 0) return "Jardin et pluie : cochez au moins un temps qui ferme le jardin.";
    return null;
  },
  zones: () => null,
  prise: (b) => {
    for (const [libelle, v, min, max] of [["Couverts par réservation", b.maxParReservation, 1, 200], ["Seuil de groupe", b.groupeMax, 2, PLAFOND.groupeMax], ["Délai de retard", b.retard, 1, 180]] as const) {
      if (v.trim() && (!entier(v) || Number(v) < min || Number(v) > max)) return `${libelle} : un nombre entier entre ${min} et ${max}.`;
    }
    return null;
  },
  "exceptions-service": (b) => {
    for (const e of b.exceptions) {
      const nom = `L'exception du ${LIBELLE[e.service].toLowerCase()}${e.du ? ` du ${e.du.slice(8)}/${e.du.slice(5, 7)}` : ""}`;
      if (!e.du || !e.au) return "Une exception n'a pas ses deux dates.";
      if (e.au < e.du) return `${nom} finit avant de commencer.`;
      if (e.ferme) continue;
      if (!!e.debut !== !!e.fin) return `${nom} : indiquez le premier et le dernier créneau, ou aucun des deux.`;
      if (e.debut && e.fin) {
        if (e.debut > e.fin) return `${nom} : le dernier créneau est avant le premier.`;
        if (e.service === "midi" ? e.fin >= "16:00" : e.debut < "16:00") return `${nom} : le midi s'arrête avant 16 h, le soir commence à partir de 16 h.`;
      }
      if (e.max.trim() && (!entier(e.max) || Number(e.max) < 1 || Number(e.max) > PLAFOND.maxParCreneau)) return `${nom} : couverts par créneau entre 1 et ${PLAFOND.maxParCreneau}.`;
    }
    return null;
  },
  fermetures: (b) => {
    return verifierFermetures(b.fermetures);
  },
  "regles-en-ligne": (b) => {
    if (!entier(b.avanceMax) || Number(b.avanceMax) < 1 || Number(b.avanceMax) > 365) return "Indiquez entre 1 et 365 jours à l'avance.";
    if (!entier(b.delai) || Number(b.delai) > 1440) return "Indiquez le délai avant le service, en minutes.";
    if (b.confirmationAuto.trim() && (!entier(b.confirmationAuto) || Number(b.confirmationAuto) < 1 || Number(b.confirmationAuto) > PLAFOND.groupeMax)) return `Le nombre de couverts confirmés d'office doit être entre 1 et ${PLAFOND.groupeMax} (vide pour toujours confirmer).`;
    return null;
  },
  emails: () => null,
  telephone: (b) => (b.tel.trim() && !normaliserTelephone(b.tel) ? "Ce numéro n'est pas reconnu." : null),
  // Une phrase par cas, la même qu'au serveur (validerNiveaux)
  habitues: (b) => { const v = validerNiveaux(niveauxSaisis(b.niveaux)); return "erreur" in v ? v.erreur : null; },
  "ordre-zones": () => null,
  "deuxieme-service": () => null,
  "heures-tables": (b) => { const v = validerHeuresTables(b.regles); return "erreur" in v ? v.erreur : null; },
  raccourcis: () => null,
  suites: (b) => (b.lienAvis.trim() && !lireLienAvis(b.lienAvis) ? LIEN_REFUSE : b.avis && !b.lienAvis.trim() ? LIEN_MANQUANT : null),
  donnees: (b) => {
    if (b.contact.trim() && !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(b.contact.trim())) return CONTACT_REFUSE;
    if (!entier(b.ans) || Number(b.ans) * 12 < DUREE_MIN_MOIS || Number(b.ans) * 12 > DUREE_MAX_MOIS) return DUREE_REFUSEE;
    return null;
  },
};
export function controlerCadre<C extends CadreReglages>(cadre: C, b: Brouillons[C], ctx: ContexteReglages): string | null {
  return CONTROLES[cadre](b, ctx);
}

export type CorpsCadre = { reglages: Record<string, unknown>; capacites?: { salle?: number | null; pergolas?: number | null; jardin?: number | null } };
/** Ce que le bouton d'un cadre envoie : ses champs, et rien d'autre */
const CORPS: { [C in CadreReglages]: (b: Brouillons[C], ctx: ContexteReglages) => CorpsCadre } = {
  heures: (b) => ({ reglages: { horaires: b.horaires } }),
  ouverture: (b) => ({ reglages: { ouverture: b.ouverture } }),
  // Le serveur retire de lui-même les réglages des créneaux que le nouvel écart ne propose plus (lireReglages)
  ecart: (b) => ({ reglages: { pas: b.pas, maxParCreneau: ouNul(b.maxParCreneau) } }),
  durees: (b) => ({ reglages: { durees: b.durees } }),
  "par-creneau": (b, { reglages }) => ({
    reglages: {
      // Seuls les créneaux proposés (horaires et écart enregistrés) partent
      creneaux: Object.fromEntries(SERVICES.map((s) => [s, Object.fromEntries(listeCreneaux(s, reglages.horaires, reglages.pas, reglages).filter((h) => b.parCreneau[s][h] && !sansEffet(b.parCreneau[s][h])).map((h) => {
        const c = b.parCreneau[s][h];
        return [h, { enLigne: c.enLigne, maxResa: ouNul(c.maxResa), maxCouverts: ouNul(c.maxCouverts), durees: c.durees }];
      }))])),
    },
  }),
  capacites: (b, { capacites }) => {
    // Les places ne partent que si elles ont changé ici : elles sont aussi écrites depuis Objectifs.
    // Salle et pergolas vont ensemble (Objectifs garde leur somme) ; le jardin part seul. Aucun réglage du cahier ne part avec elles.
    const abri = b.salle.trim() !== nombre(capacites.salle) || b.pergolas.trim() !== nombre(capacites.pergolas);
    const jardin = b.jardin.trim() !== nombre(capacites.jardin);
    return { reglages: {}, ...(abri || jardin ? { capacites: { ...(abri ? { salle: ouNul(b.salle), pergolas: ouNul(b.pergolas) } : {}), ...(jardin ? { jardin: ouNul(b.jardin) } : {}) } } : {}) };
  },
  jardin: (b) => ({
    reglages: { jardin: { position: b.position, saison: estJourMois(b.saisonDu) && estJourMois(b.saisonAu) ? { du: b.saisonDu, au: b.saisonAu } : null, pluie: { actif: b.pluieActive && b.typesPluie.length > 0, types: b.typesPluie } } },
  }),
  zones: (b) => ({ reglages: { enLigne: { zones: b.zones } } }),
  prise: (b) => ({ reglages: { obligatoires: b.obligatoires, maxParReservation: ouNul(b.maxParReservation), groupeMax: ouNul(b.groupeMax), retardMinutes: ouNul(b.retard) } }),
  "exceptions-service": (b) => ({
    reglages: { exceptions: b.exceptions.map((e) => ({ du: e.du, au: e.au, service: e.service, ferme: e.ferme, debut: e.ferme ? null : e.debut || null, fin: e.ferme ? null : e.fin || null, maxParCreneau: !e.ferme && e.max.trim() ? Number(e.max) : null, motif: e.motif })) },
  }),
  fermetures: (b) => ({ reglages: { fermetures: b.fermetures } }),
  "regles-en-ligne": (b) => ({ reglages: { enLigne: { ouvert: b.ouvert, confirmationAuto: ouNul(b.confirmationAuto), avanceMaxJours: Number(b.avanceMax), delaiMinutes: Number(b.delai) } } }),
  emails: (b) => ({ reglages: { enLigne: { emails: b.emails, rappel: b.rappel } } }),
  telephone: (b) => ({ reglages: { telephoneRestaurant: b.tel.trim() } }),
  habitues: (b) => ({ reglages: { habitues: niveauxSaisis(b.niveaux) } }),
  "ordre-zones": (b) => ({ reglages: { ordreZones: b.ordreZones } }),
  "deuxieme-service": (b) => ({ reglages: { regrouperServices: b.regrouper } }),
  "heures-tables": (b) => ({ reglages: { heuresTables: b.regles } }),
  suites: (b) => ({ reglages: { suites: { ...b, lienAvis: b.lienAvis.trim() } } }),
  raccourcis: (b) => ({ reglages: { raccourcis: b.etats } }),
  donnees: (b) => ({ reglages: { donnees: { responsable: b.responsable.trim(), contact: b.contact.trim(), dureeMois: Number(b.ans) * 12, purge: b.purge } } }),
};
export function corpsCadre<C extends CadreReglages>(cadre: C, b: Brouillons[C], ctx: ContexteReglages): CorpsCadre {
  return CORPS[cadre](b, ctx);
}

/**
 * Les sous-menus de la page, dans l'ordre de la liste, et les cadres que chacun montre (ceux qui s'enregistrent).
 * « Réservation en ligne » montre en plus le lien et le code à copier, « Plans de salle » mène à l'atelier et tient l'ordre des tables, « Fichier clients » mène ailleurs,
 * « Étiquettes » tient le catalogue des étiquettes du fichier clients (ReglagesEtiquettes, /api/reservations/etiquettes).
 * La clé d'un sous-menu est la valeur de `?reglage=` : ce sont celles du catalogue de Paramètres (src/lib/parametres.ts).
 */
export const ANCRES_REGLAGES = ["horaires", "creneaux", "places", "zones", "prise", "exceptions", "en-ligne", "telephone", "plans", "etiquettes", "habitues", "clients"] as const;
export type AncreReglages = (typeof ANCRES_REGLAGES)[number];
export type SujetReglages = { cle: AncreReglages; titre: string; cadres: readonly CadreReglages[]; direction?: boolean };
export const SUJETS_REGLAGES: readonly SujetReglages[] = [
  { cle: "horaires", titre: "Horaires", cadres: ["heures", "ouverture"] },
  { cle: "creneaux", titre: "Créneaux", cadres: ["ecart", "durees", "par-creneau"] },
  { cle: "places", titre: "Places et jardin", cadres: ["capacites", "jardin"] },
  { cle: "zones", titre: "Zones par service", cadres: ["zones"] },
  { cle: "prise", titre: "Prise de réservation", cadres: ["prise", "raccourcis"] },
  { cle: "exceptions", titre: "Exceptions et fermetures", cadres: ["exceptions-service", "fermetures"] },
  { cle: "en-ligne", titre: "Réservation en ligne", cadres: ["regles-en-ligne", "emails", "suites"] },
  { cle: "telephone", titre: "Téléphone", cadres: ["telephone"] },
  // L'ordre des tables y a aussi son cadre : il part avec les plans (/api/reservations/plan), pas avec les réglages
  { cle: "plans", titre: "Plans de salle", cadres: ["ordre-zones", "deuxieme-service", "heures-tables"] },
  // Le catalogue des étiquettes du fichier clients : ses cadres ne sont pas des réglages du cahier, ils ont leur propre route
  { cle: "etiquettes", titre: "Étiquettes", cadres: [] },
  { cle: "habitues", titre: "Statut des clients", cadres: ["habitues"] },
  { cle: "clients", titre: "Fichier clients", cadres: ["donnees"], direction: true },
];
export const estAncreReglages = (v: unknown): v is AncreReglages => ANCRES_REGLAGES.includes(v as AncreReglages);
/** Les sous-menus que la personne voit : « Fichier clients » est réservé à la direction */
export const sujetsVisibles = (direction: boolean): SujetReglages[] => SUJETS_REGLAGES.filter((s) => direction || !s.direction);
/**
 * Le sous-menu que demande `?reglage=`. Sans clé, avec une clé inconnue (un ancien lien) ou avec un sous-menu que la
 * personne ne voit pas : le premier. La clé d'un cadre mène au sous-menu qui le montre.
 */
export function sujetDemande(cle: string | null | undefined, direction: boolean): AncreReglages {
  const visibles = sujetsVisibles(direction);
  const trouve = visibles.find((s) => s.cle === cle) ?? visibles.find((s) => (s.cadres as readonly string[]).includes(cle ?? ""));
  return (trouve ?? visibles[0]).cle;
}
/** Les sous-menus dont au moins un des cadres donnés fait partie (ceux qui ont une saisie non enregistrée, une erreur…) */
export const sujetsDesCadres = (cadres: readonly CadreReglages[]): AncreReglages[] => SUJETS_REGLAGES.filter((s) => s.cadres.some((c) => cadres.includes(c))).map((s) => s.cle);
/** L'adresse de la page des réglages du cahier, sur un sous-menu si on le nomme */
export const lienReglagesCahier = (ancre?: AncreReglages) => (ancre ? `/reservations/reglages?reglage=${ancre}` : "/reservations/reglages");
