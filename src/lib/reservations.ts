/**
 * Cahier de réservations (23/12/2026) : les règles partagées par l'écran et l'API.
 * Pas d'accès à la base ici, seulement du calcul (testé dans __tests__/reservations.test.ts).
 */
import { lireSuites, suitesDefaut, type SuitesVisite } from "@/lib/reservationsSuites";
import { donneesDefaut, lireDonnees, type DonneesClients } from "@/lib/reservationsDonnees";
import { cleEtiquette, type TeinteEtiquette } from "@/lib/reservationsEtiquettes";
import { NIVEAUX_DEPART, lireNiveaux, type NiveauHabitue } from "@/lib/reservationsNiveaux";
import { lireHeuresTables, lireOrdreZones, type RegleHeures } from "@/lib/reservationsHeures";

export type ServiceResa = "midi" | "soir";
/**
 * Les états d'une réservation, dans l'ordre de la vie d'une table (liste arrêtée avec la direction le 23/12/2026,
 * d'après ceux de l'ancien outil).
 */
export type StatutResa = "en_attente" | "confirmee" | "a_reconfirmer" | "reconfirmee" | "arrivee" | "assise" | "addition" | "terminee" | "annulee" | "no_show" | "liste_attente";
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
  prenom: string | null;
  /** Posé par l'écran, jamais lu ni écrit en base : le prénom de la fiche client quand la réservation n'en a pas (avecPrenomFiche) */
  prenom_fiche?: string | null;
  /** "mme" ou "m" */
  civilite: CiviliteResa | null;
  /** Le membre du personnel qui a pris la réservation */
  pris_par: string | null;
  /** Le client souhaite le jardin si la météo le permet */
  jardin_souhaite?: boolean;
  telephone: string | null;
  email: string | null;
  zone: ZoneResa | null;
  table_label: string | null;
  statut: StatutResa;
  origine: OrigineResa;
  notes: string | null;
  client_id: string | null;
  /** Quand la réservation a été prise (horodatage de la base) */
  created_at?: string | null;
  /** Ce qui a été envoyé au client et ce qu'il a fait depuis son lien, du plus ancien au plus récent (jamais le jeton) */
  journal?: LigneJournalResa[];
  /**
   * Le nouvel horaire proposé au client par e-mail, tant qu'il n'a pas répondu (voir propositionEnAttente dans
   * reservationsEchanges.ts) : le jour, l'heure (HH:MM) et l'instant de la proposition. Absents tant que la base ne les porte pas.
   */
  proposition_jour?: string | null;
  proposition_heure?: string | null;
  proposition_le?: string | null;
  /** Quand les clients se sont assis (horodatage ISO), le temps du service ; absent si la réponse ne le dit pas (voir reservationsAssises.ts) */
  assise_le?: string | null;
  /**
   * La prise enrichie (migration « reservations_etiquettes_couleur_option », voir reservationsPrise.ts). Absents tant que
   * la base ne les porte pas. `etiquettes` : celles que cette personne a le droit de lire.
   */
  etiquettes?: string[];
  /** Vrai : la réservation porte des étiquettes que cette personne ne peut pas lire */
  etiquettes_masquees?: boolean;
  /** La zone que le client a demandée ; vide : sans préférence, l'équipe le place où elle veut. Absente tant que la base ne la porte pas. */
  zone_souhaitee?: ZoneResa | null;
  /** Une teinte de la palette des étiquettes */
  couleur?: TeinteEtiquette | null;
  /** « Sous option » : la limite pour la confirmer (horodatage de la base) */
  option_jusqu_au?: string | null;
};

/**
 * Ce que le journal d'une réservation garde. Les six premiers : le suivi par le client (24/12/2026). Les quatre
 * derniers (25/12/2026) : un message libre envoyé par l'équipe, un nouvel horaire proposé, et la réponse du client.
 */
export const TYPES_JOURNAL = ["demande", "confirmation", "rappel", "annulation", "annulation_client", "reconfirmation_client", "message", "proposition", "proposition_acceptee", "proposition_refusee", "absence", "avis"] as const;
export type TypeJournalResa = (typeof TYPES_JOURNAL)[number];
/** Une ligne du journal d'une réservation, telle que /api/reservations la rend */
export type LigneJournalResa = {
  type: TypeJournalResa;
  issue: "envoye" | "non_envoye" | "fait";
  /** Horodatage ISO (UTC) */
  cree_le: string;
};
const QUAND_JOURNAL = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** « le 24/12 à 10:32 », à l'heure de Paris ; vide si l'horodatage est illisible */
function quandJournal(iso: string): string {
  const d = new Date(iso);
  if (typeof iso !== "string" || Number.isNaN(d.getTime())) return "";
  const p = Object.fromEntries(QUAND_JOURNAL.formatToParts(d).map((x) => [x.type, x.value]));
  return ` le ${p.day}/${p.month} à ${p.hour}:${p.minute}`;
}
/** Une ligne du journal en clair pour la fiche : « Confirmation envoyée le 24/12 à 10:32 » ; null pour une ligne inconnue */
export function journalEnClair(l: LigneJournalResa): string | null {
  const quand = quandJournal(l.cree_le), rate = l.issue === "non_envoye";
  switch (l.type) {
    case "demande": return `Demande reçue : e-mail ${rate ? "non envoyé" : "envoyé"}${quand}`;
    case "confirmation": return `Confirmation ${rate ? "non envoyée" : "envoyée"}${quand}`;
    case "rappel": return `Rappel ${rate ? "non envoyé" : "envoyé"}${quand}`;
    case "annulation": return `E-mail d'annulation ${rate ? "non envoyé" : "envoyé"}${quand}`;
    case "annulation_client": return `Annulée par le client${quand}`;
    case "reconfirmation_client": return `Reconfirmée par le client${quand}`;
    case "message": return `Message ${rate ? "non envoyé" : "envoyé"}${quand}`;
    case "proposition": return rate ? `Nouvel horaire : e-mail non envoyé${quand}` : `Nouvel horaire proposé${quand}`;
    case "proposition_acceptee": return `Nouvel horaire accepté par le client${quand}`;
    case "proposition_refusee": return `Nouvel horaire refusé par le client${quand}`;
    case "absence": return `Message après l'absence ${rate ? "non envoyé" : "envoyé"}${quand}`;
    case "avis": return `Demande d'avis Google ${rate ? "non envoyée" : "envoyée"}${quand}`;
    default: return null;
  }
}
/**
 * La réservation est-elle annulée parce que le client l'a annulée depuis son lien ? Vrai si elle est annulée et que
 * le dernier geste du client au journal est une annulation.
 */
export function annuleeParClient(r: Pick<Reservation, "statut" | "journal">): boolean {
  if (r.statut !== "annulee" || !Array.isArray(r.journal)) return false;
  const gestes = r.journal.filter((l) => l.type === "annulation_client" || l.type === "reconfirmation_client");
  return gestes.length > 0 && gestes[gestes.length - 1].type === "annulation_client";
}

/**
 * Ce qu'une modification faite dans le cahier entraîne pour le suivi par le client (règle pure, appliquée par le PATCH) :
 * - l'adresse e-mail change : le lien de suivi déjà envoyé à l'ancienne adresse ne doit plus rien ouvrir (jeton neuf) ;
 * - la date change : le rappel de la veille et la reconfirmation valaient pour l'ancienne date. Le rappel se retire du
 *   journal (il repartira la veille de la nouvelle date) et, si l'équipe ne choisit pas elle-même un état, une
 *   réservation « à reconfirmer » ou « reconfirmée » redevient « confirmée » ;
 * - l'équipe rétablit une réservation annulée : l'annulation du client ne vaut plus, elle se retire du journal.
 */
export function suiteModification(
  avant: { statut: string | null | undefined; jour: string | null | undefined; email: string | null | undefined },
  valeurs: Record<string, unknown>,
): { statut: "confirmee" | null; nouveauJeton: boolean; retirer: ("rappel" | "annulation_client")[] } {
  const adresse = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");
  const nouveauJeton = "email" in valeurs && adresse(valeurs.email) !== adresse(avant.email);
  const dateChange = typeof valeurs.jour === "string" && valeurs.jour !== avant.jour;
  const statutVoulu = typeof valeurs.statut === "string" ? valeurs.statut : null;
  const retirer: ("rappel" | "annulation_client")[] = [];
  if (dateChange) retirer.push("rappel");
  if (avant.statut === "annulee" && statutVoulu && statutVoulu !== "annulee") retirer.push("annulation_client");
  const statut = dateChange && !statutVoulu && (avant.statut === "a_reconfirmer" || avant.statut === "reconfirmee") ? "confirmee" as const : null;
  return { statut, nouveauJeton, retirer };
}

export type CiviliteResa = "mme" | "m";
export const CIVILITES: CiviliteResa[] = ["mme", "m"];
export const LIBELLE_CIVILITE: Record<CiviliteResa, string> = { mme: "Mme", m: "M." };
/** Le nom tel qu'on le lit dans la liste du jour : prénom puis nom */
export const nomComplet = (r: Pick<Reservation, "nom"> & { prenom?: string | null; prenom_fiche?: string | null }) => [r.prenom || r.prenom_fiche, r.nom].filter(Boolean).join(" ");

const cleFamille = (nom: string | null | undefined): string => cleEtiquette((nom ?? "").replace(/\s+/g, " "));
/**
 * Le prénom de la fiche client, seulement si la fiche porte le même nom de famille (casse et accents ignorés) et que les
 * civilités, quand les deux sont notées, ne se contredisent pas (« M. » et « Mme » sur un même numéro) ; null sinon
 */
export function prenomDeFiche(nom: string, civilite: CiviliteResa | null | undefined, fiche: { nom: string | null; prenom?: string | null; civilite?: string | null } | null | undefined): string | null {
  if (civilite && fiche?.civilite && civilite !== fiche.civilite) return null;
  const prenom = fiche?.prenom?.trim();
  return prenom && cleFamille(nom) !== "" && cleFamille(nom) === cleFamille(fiche?.nom) ? prenom : null;
}
/** Une réservation sans prénom reçoit, pour l'affichage seulement, celui de sa fiche client (`prenom_fiche`) ; `prenom` n'est jamais touché */
export function avecPrenomFiche(r: Reservation, fiches: Readonly<Record<string, { nom: string | null; prenom: string | null; civilite?: string | null }>>): Reservation {
  const prenom = r.prenom?.trim() || !r.client_id ? null : prenomDeFiche(r.nom, r.civilite, fiches[r.client_id]);
  return prenom ? { ...r, prenom_fiche: prenom } : r;
}

/** Ce que la prise de réservation exige en plus du nom (toujours demandé) ; réglable par la direction */
export type Obligatoires = { prenom: boolean; telephone: boolean; email: boolean; prisPar: boolean };
export const OBLIGATOIRES_DEFAUT: Obligatoires = { prenom: false, telephone: false, email: false, prisPar: true };
export const LIBELLE_OBLIGATOIRE: Record<keyof Obligatoires, string> = { prenom: "Prénom", telephone: "Téléphone", email: "E-mail", prisPar: "Membre du personnel" };

export const STATUTS: StatutResa[] = ["en_attente", "confirmee", "a_reconfirmer", "reconfirmee", "arrivee", "assise", "addition", "terminee", "annulee", "no_show", "liste_attente"];
export const LIBELLE_STATUT: Record<StatutResa, string> = {
  en_attente: "En attente client", confirmee: "Confirmé", a_reconfirmer: "En attente de reconfirmation", reconfirmee: "Reconfirmé",
  arrivee: "Arrivé", assise: "Assis", addition: "À l'addition", terminee: "Terminé", annulee: "Annulé", no_show: "No-show", liste_attente: "Liste d'attente",
};
/** Pas encore là : c'est sur ces états que porte le signal de retard */
export const ATTENDUS: StatutResa[] = ["en_attente", "confirmee", "a_reconfirmer", "reconfirmee"];
/**
 * Sous option : une limite est posée et la réservation est encore attendue. Arrivée, annulée ou terminée, l'option ne
 * veut plus rien dire. Elle garde son état et prend sa place comme les autres ; seuls les e-mails s'en trouvent retenus.
 */
export const sousOption = (r: { statut: string | null | undefined; option_jusqu_au?: string | null }): boolean => !!r.option_jusqu_au && (ATTENDUS as string[]).includes(String(r.statut));
/** Venus : arrivés, à table, à l'addition ou repartis */
export const VENUS: StatutResa[] = ["arrivee", "assise", "addition", "terminee"];
/** Une ligne du menu ouvert depuis la pastille d'état : l'état où passer, et son nom dans le menu */
export type EtatPropose = { vers: StatutResa; libelle: string };
/** Les états du service, dans l'ordre du menu : la vie de la table, puis ce qui la retire du cahier */
/** Les boutons rapides tant que rien n'est choisi dans les réglages (demande de Paul), et leur nombre au plus */
export const RACCOURCIS_DEPART: StatutResa[] = ["assise", "terminee", "annulee"];
export const RACCOURCIS_MAX = 3;
/** Une liste choisie, même vide, est gardée ; ce qui n'est pas un état du menu, et les doublons, en sortent. Absente : celle de départ. */
export const lireRaccourcis = (v: unknown): StatutResa[] => (Array.isArray(v) ? [...new Set(v)].filter((x): x is StatutResa => ETATS_MENU.includes(x as StatutResa)).slice(0, RACCOURCIS_MAX) : [...RACCOURCIS_DEPART]);
export const ETATS_MENU: StatutResa[] = ["arrivee", "assise", "addition", "terminee", "annulee", "no_show"];
/**
 * Les états proposés dans le menu de la pastille d'état (liste du jour), dans l'ordre : « Confirmer » pour une demande
 * en attente, puis Arrivé, Assis, À l'addition, Terminé, Annulé, No-show. Jamais l'état actuel. Pour un jour à venir,
 * personne n'est encore là : seulement « Confirmer » (demande en attente) et « Annulé ». Une réservation en liste
 * d'attente ne se sort de la liste que par la fiche, qui montre les alertes de places : le menu ne propose que « Annulé ».
 * Un client de passage (pris sur place, déjà là : estPassage) n'a pas réservé : ni « Arrivé » ni « No-show » pour lui.
 * Une réservation terminée est verrouillée : aucun état proposé.
 */
/**
 * Une réservation terminée est verrouillée (26/12/2026, demande de Paul) : elle reste en mémoire, mais ni son état, ni sa
 * fiche, ni sa table ne se changent plus. Seul « Annuler », proposé huit secondes après le geste, revient en arrière.
 * Dupliquer, écrire au client, voir sa fiche et l'historique restent possibles. C'est un verrou d'écran : le serveur ne refuse rien.
 * Un responsable peut la rouvrir (« Rouvrir la réservation ») : elle retrouve alors tous ses gestes sur cet écran.
 */
export const verrouillee = (r: Pick<Reservation, "statut">): boolean => r.statut === "terminee";
export const RAISON_VERROU = "Terminée : elle ne se modifie plus";
export function etatsProposes(r: Pick<Reservation, "statut" | "jour"> & { origine?: OrigineResa | null }, aujourdhui: string, /** Rouverte par un responsable */ rouverte = false): EtatPropose[] {
  if (verrouillee(r) && !rouverte) return [];
  const confirmer: EtatPropose[] = r.statut === "en_attente" ? [{ vers: "confirmee", libelle: "Confirmer" }] : [];
  const passage = r.origine === "sur_place" && VENUS.includes(r.statut);
  const possibles = r.jour > aujourdhui || r.statut === "liste_attente" ? (["annulee"] as StatutResa[]) : ETATS_MENU;
  return [...confirmer, ...possibles.filter((s) => s !== r.statut && !(passage && (s === "arrivee" || s === "no_show"))).map((s) => ({ vers: s, libelle: LIBELLE_STATUT[s] }))];
}
export const ZONES: ZoneResa[] = ["salle", "pergolas", "jardin"];
export const LIBELLE_ZONE: Record<ZoneResa, string> = { salle: "Salle", pergolas: "Pergolas", jardin: "Jardin" };
export const ORIGINES: OrigineResa[] = ["telephone", "sur_place", "en_ligne", "autre"];
export const LIBELLE_ORIGINE: Record<OrigineResa, string> = { telephone: "Téléphone", sur_place: "Sur place", en_ligne: "En ligne", autre: "Autre" };

/**
 * Réglages du cahier, par établissement (table etablissement_params, clé « reservations »).
 * Le cahier prévient quand une réservation sort de ces règles, il ne bloque pas : l'équipe décide.
 */
/**
 * Une fermeture exceptionnelle de tout le restaurant, au service près : du service `duService` du premier jour au service
 * `auService` du dernier, bornes comprises. Sans eux (fermeture enregistrée avant le 24/12/2026) : du midi du premier jour
 * au soir du dernier. `lireReglages` les remplit toujours ; tout le code passe par `fermetureCouvre`.
 */
export type Fermeture = { du: string; duService?: ServiceResa; au: string; auService?: ServiceResa; motif: string };
/**
 * Exception sur un service, pour un jour ou une période (bornes comprises) : le service est fermé, ou ouvert
 * avec d'autres horaires ou une autre limite par créneau. Une exception « ouvert » ouvre aussi un jour
 * habituellement fermé. Ce qui vaut null reprend le réglage habituel.
 */
export type ExceptionResa = {
  du: string; au: string; service: ServiceResa; ferme: boolean;
  debut: string | null; fin: string | null; maxParCreneau: number | null; motif: string;
};
/** Places par zone ; pergolas à null = elles ne sont pas comptées à part et font partie de la salle */
export type Capacites = { salle: number | null; pergolas: number | null; jardin: number | null };
export type ReglagesResa = {
  /** Premier et dernier créneau de chaque service */
  horaires: Record<ServiceResa, { debut: string; fin: string }>;
  /** Services ouverts par jour de la semaine, 0 = dimanche … 6 = samedi */
  ouverture: Record<ServiceResa, boolean>[];
  /** Écart entre deux créneaux, en minutes */
  pas: number;
  /** Couverts qui peuvent arriver sur un même créneau ; null = pas de limite */
  maxParCreneau: number | null;
  /** Au-delà, la réservation est signalée comme un groupe ; null = pas de seuil */
  groupeMax: number | null;
  /** Fermetures exceptionnelles (congés, privatisation), au service près, bornes comprises */
  fermetures: Fermeture[];
  /** Exceptions par date sur un service */
  exceptions: ExceptionResa[];
  /** Places sous les pergolas, comptées à part de la salle ; null = comprises dans la salle */
  placesPergolas: number | null;
  /** Champs exigés à la prise d'une réservation, en plus du nom */
  obligatoires: Obligatoires;
  /** Le jardin : ouvert, fermé ou selon la saison, et fermé ou non quand la pluie est annoncée (voir jardinDu) */
  jardin: ReglageJardin;
  /**
   * Les prévisions lues par le serveur pour la période affichée. Jamais enregistrées avec les réglages (lireReglages
   * ne les lit pas) : elles accompagnent seulement les réglages rendus au cahier et au moteur. Absentes = pas de prévision.
   */
  previsions?: PrevisionsJardin;
  /** Durée prévue d'une table, en minutes, par taille de groupe (voir TRANCHES) */
  durees: number[];
  /** Couverts au plus pour une seule réservation ; null = pas de limite */
  maxParReservation: number | null;
  /** Une réservation attendue est signalée en retard après ce délai, en minutes ; null = pas de signal */
  retardMinutes: number | null;
  /** Après la visite : message à qui n'est pas venu, demande d'avis Google (reservationsSuites.ts) */
  suites: SuitesVisite;
  /** Les données des clients : qui en répond, durée de conservation, effacement automatique (reservationsDonnees.ts) */
  donnees: DonneesClients;
  /** Les états proposés en glissant une ligne de la liste du jour, dans l'ordre des boutons ; trois au plus, aucun = pas de glissement */
  raccourcis: StatutResa[];
  /** Réglages propres à un créneau, par service puis par heure ; ce qui manque suit le service */
  creneaux: Record<ServiceResa, Record<string, ReglageCreneau>>;
  /** Ce que chaque zone accepte sur chaque service, et les règles de la réservation en ligne */
  enLigne: ReglagesEnLigne;
  /**
   * Le numéro de téléphone du restaurant, normalisé (voir normaliserTelephone) ; vide tant qu'il n'est pas saisi.
   * Avec lui, la page de réservation, la page de suivi et les e-mails disent « appelez-nous au … ». Aucun numéro n'est écrit dans le code.
   */
  telephoneRestaurant: string;
  /** Les niveaux d'habitués selon le nombre de venues, du plus petit au plus grand ; NIVEAUX_DEPART tant que rien n'est enregistré */
  habitues: NiveauHabitue[];
  /** Sans zone demandée, les zones se cherchent dans cet ordre (toujours les trois ; le jardin seulement s'il est ouvert) */
  ordreZones: ZoneResa[];
  /** À taille et zone égales, reprendre d'abord une table qui se libère juste avant (RENOUVELLEMENT_MINUTES) */
  regrouperServices: boolean;
  /** Les heures d'arrivée acceptées par des tables ou des zones ; sans règle, ouvertes à toute heure */
  heuresTables: RegleHeures[];
  /**
   * Qui a changé chaque cadre de la page des réglages en dernier, et quand (voir CADRES_REGLAGES, ANCIENS_CADRES). Un cadre absent
   * n'a jamais été changé depuis que cette trace existe : la page n'écrit alors rien. Tenu par le serveur seulement.
   */
  modifs: ModifsReglages;
};
/**
 * Les cadres de la page des réglages du cahier (/reservations/reglages) qui s'enregistrent, chacun seul, avec sa propre
 * trace dans `modifs`. Ils sont rangés par sous-menu dans SUJETS_REGLAGES (src/lib/reservationsReglages.ts) : c'est la
 * clé du sous-menu, pas celle du cadre, que porte `?reglage=`.
 */
export const CADRES_REGLAGES = ["heures", "ouverture", "ecart", "durees", "par-creneau", "capacites", "jardin", "zones", "prise", "exceptions-service", "fermetures", "regles-en-ligne", "emails", "telephone", "habitues", "ordre-zones", "deuxieme-service", "heures-tables", "raccourcis", "suites", "donnees"] as const;
export type CadreReglages = (typeof CADRES_REGLAGES)[number];
/**
 * Les cadres d'avant les sous-menus (24/12/2026), découpés depuis : leurs traces restent en base sous leur ancien nom.
 * Elles ne gardent plus les cadres d'aujourd'hui (seulement l'envoi d'une page restée sur la version d'avant, `ancienCadreDepasse`) ; un cadre né de la découpe et jamais changé depuis montre celle du cadre dont il vient.
 */
export const ANCIENS_CADRES = ["horaires", "creneaux", "places", "exceptions", "en-ligne"] as const;
export type AncienCadre = (typeof ANCIENS_CADRES)[number];
export const CADRE_D_AVANT: Partial<Record<CadreReglages, AncienCadre>> = {
  heures: "horaires", ouverture: "horaires", ecart: "creneaux", durees: "creneaux", "par-creneau": "creneaux", capacites: "places", jardin: "places",
  "exceptions-service": "exceptions", fermetures: "exceptions", "regles-en-ligne": "en-ligne", emails: "en-ligne",
};
const TITRE_ANCIEN_CADRE: Record<AncienCadre, string> = {
  horaires: "Horaires et jours d'ouverture", creneaux: "Créneaux", places: "Places et jardin", exceptions: "Exceptions et fermetures", "en-ligne": "Réservation en ligne",
};
/** `le` : l'instant de l'enregistrement (ISO) ; `par` : le prénom de la personne, vide s'il n'est pas connu. Jamais d'adresse e-mail. */
export type ModifCadre = { le: string; par: string };
export type ModifsReglages = Partial<Record<CadreReglages | AncienCadre, ModifCadre>>;
/** Les traces lues de la base (cadres d'aujourd'hui et d'avant) : un nom inconnu, une date illisible ou un prénom qui ressemble à une adresse sont écartés */
export function lireModifs(brut: unknown): ModifsReglages {
  const sortie: ModifsReglages = {};
  if (!brut || typeof brut !== "object") return sortie;
  const b = brut as Record<string, unknown>;
  for (const cadre of [...CADRES_REGLAGES, ...ANCIENS_CADRES]) {
    const m = b[cadre] as { le?: unknown; par?: unknown } | null | undefined;
    if (!m || typeof m !== "object" || typeof m.le !== "string" || Number.isNaN(Date.parse(m.le))) continue;
    const par = typeof m.par === "string" && !m.par.includes("@") ? m.par.trim().slice(0, 60) : "";
    sortie[cadre] = { le: m.le, par };
  }
  return sortie;
}
export const estAncienCadre = (v: unknown): v is AncienCadre => ANCIENS_CADRES.includes(v as AncienCadre);
/**
 * Une page restée ouverte sur la version d'avant les sous-menus envoie tout un ancien cadre (`ancien`), lu à la date `vu`.
 * Vrai si elle écraserait un changement qu'elle n'a pas vu : la trace de l'ancien cadre n'est plus celle qu'elle a lue,
 * ou l'un des cadres nés de sa découpe a été enregistré depuis (ou l'a été alors qu'elle n'avait lu aucune trace).
 */
export function ancienCadreDepasse(modifs: ModifsReglages, ancien: AncienCadre, vu: string | null): boolean {
  if ((modifs[ancien]?.le ?? null) !== vu) return true;
  return CADRES_REGLAGES.some((c) => {
    const le = CADRE_D_AVANT[c] === ancien ? modifs[c]?.le : undefined;
    return le !== undefined && (vu === null || Date.parse(le) > Date.parse(vu));
  });
}
/** Ce que chaque cadre règle, mis à plat pour être comparé. Les services rouverts à la main malgré la pluie n'appartiennent à aucun cadre. */
const contenuCadre = (r: ReglagesResa, c: Capacites): Record<CadreReglages, unknown> => ({
  heures: [r.horaires.midi.debut, r.horaires.midi.fin, r.horaires.soir.debut, r.horaires.soir.fin],
  ouverture: r.ouverture.map((o) => [o.midi, o.soir]),
  ecart: [r.pas, r.maxParCreneau],
  durees: r.durees,
  "par-creneau": (["midi", "soir"] as ServiceResa[]).map((s) => Object.keys(r.creneaux[s]).sort().map((h) => { const x = r.creneaux[s][h]; return [h, x.enLigne, x.maxResa, x.maxCouverts, x.durees]; })),
  capacites: [c.salle, c.pergolas, c.jardin, r.placesPergolas],
  jardin: [r.jardin.position, r.jardin.saison?.du ?? null, r.jardin.saison?.au ?? null, r.jardin.pluie.actif, r.jardin.pluie.types],
  zones: (["midi", "soir"] as ServiceResa[]).map((s) => ZONES.map((z) => r.enLigne.zones[s][z])),
  prise: [r.obligatoires.prenom, r.obligatoires.telephone, r.obligatoires.email, r.obligatoires.prisPar, r.maxParReservation, r.groupeMax, r.retardMinutes],
  "exceptions-service": r.exceptions.map((e) => [e.du, e.au, e.service, e.ferme, e.debut, e.fin, e.maxParCreneau, e.motif]),
  fermetures: r.fermetures.map((f) => [f.du, debutFermeture(f), f.au, finFermeture(f), f.motif]),
  "regles-en-ligne": [r.enLigne.ouvert, r.enLigne.confirmationAuto, r.enLigne.avanceMaxJours, r.enLigne.delaiMinutes],
  emails: [r.enLigne.emails, r.enLigne.rappel],
  telephone: r.telephoneRestaurant,
  habitues: r.habitues.map((n) => [n.nom, n.des, n.couleur]),
  "ordre-zones": r.ordreZones,
  "deuxieme-service": r.regrouperServices,
  raccourcis: r.raccourcis,
  suites: [r.suites.absence, r.suites.avis, r.suites.lienAvis],
  donnees: [r.donnees.responsable, r.donnees.contact, r.donnees.dureeMois, r.donnees.purge],
  "heures-tables": r.heuresTables.map((x) => [x.zone, x.tables, x.service, x.plages.map((p) => [p.debut, p.fin]), x.jours]),
});
/**
 * Les cadres dont le contenu n'est plus le même entre deux états des réglages (et des places). C'est le serveur
 * qui s'en sert pour noter qui a changé quoi : un cadre enregistré sans rien y changer ne prend pas de nouvelle date.
 * Changer les horaires ou l'écart peut retirer des réglages de créneaux devenus orphelins : le cadre « Créneau par créneau » est alors changé lui aussi.
 */
export function cadresChanges(avant: ReglagesResa, apres: ReglagesResa, placesAvant: Capacites, placesApres: Capacites): CadreReglages[] {
  const a = contenuCadre(avant, placesAvant), b = contenuCadre(apres, placesApres);
  return CADRES_REGLAGES.filter((c) => JSON.stringify(a[c]) !== JSON.stringify(b[c]));
}
/** « Mise à jour le 23/12/2026, par Camille » ; la date est celle de Paris. Sans prénom connu, la date seule. */
export function miseAJourEnClair(m: ModifCadre | undefined): string | null {
  if (!m) return null;
  const t = Date.parse(m.le);
  if (Number.isNaN(t)) return null;
  const jour = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(t));
  return `Mise à jour le ${jour}${m.par ? `, par ${m.par}` : ""}`;
}
/**
 * Ce qu'un cadre écrit à côté de son bouton. Sa propre trace d'abord. Sinon, pour un cadre né de la découpe d'un cadre
 * d'avant les sous-menus, la trace de ce cadre-là, dite comme telle : on ne sait pas lequel de ses champs avait changé.
 */
export function miseAJourDuCadre(modifs: ModifsReglages | undefined, cadre: CadreReglages): string | null {
  const propre = miseAJourEnClair(modifs?.[cadre]);
  if (propre) return propre;
  const ancien = CADRE_D_AVANT[cadre];
  const heritee = ancien ? miseAJourEnClair(modifs?.[ancien]) : null;
  return ancien && heritee ? `${heritee}, dans l'ancien cadre « ${TITRE_ANCIEN_CADRE[ancien]} »` : null;
}
/** en_ligne : proposée au client sur le site ; main : placée par l'équipe seulement ; fermee : pas utilisée sur ce service */
export type EtatZone = "en_ligne" | "main" | "fermee";
export const ETATS_ZONE: EtatZone[] = ["en_ligne", "main", "fermee"];
export const LIBELLE_ETAT_ZONE: Record<EtatZone, string> = { en_ligne: "En ligne", main: "À la main", fermee: "Fermée" };
export type ReglagesEnLigne = {
  zones: Record<ServiceResa, Record<ZoneResa, EtatZone>>;
  /** Jusqu'à ce nombre de couverts, une demande en ligne est confirmée d'office ; au-delà elle attend une réponse. null = toujours confirmée */
  confirmationAuto: number | null;
  /** On ne réserve pas en ligne plus de tant de jours à l'avance */
  avanceMaxJours: number;
  /** La réservation en ligne s'arrête tant de minutes avant le début du service */
  delaiMinutes: number;
  /** La réservation en ligne est-elle ouverte au public ? Fermée tant que le restaurateur ne l'a pas ouverte. */
  ouvert: boolean;
  /** Envoyer un e-mail de confirmation au client après une demande en ligne */
  emails: boolean;
  /** Envoyer un rappel la veille, avec demande de reconfirmation (la réservation passe « à reconfirmer ») */
  rappel: boolean;
};
/**
 * Le jardin (23/12/2026). Trois positions : ouvert, fermé, ou selon la saison (du … au …, chaque année).
 * En plus, le jardin peut fermer de lui-même les services pour lesquels la pluie est annoncée.
 */
export type PositionJardin = "ouvert" | "ferme" | "saison";
export const POSITIONS_JARDIN: PositionJardin[] = ["ouvert", "ferme", "saison"];
export const LIBELLE_POSITION_JARDIN: Record<PositionJardin, string> = { ouvert: "Ouvert", ferme: "Fermé", saison: "Selon la saison" };
/**
 * Ce que la prévision enregistrée dit du temps. L'application ne garde ni probabilité de pluie ni millimètres :
 * seulement le pictogramme de la prévision (table meteo_daily, colonne icon), qui range le temps en familles.
 * Le « seuil » de la fermeture par la pluie se règle donc en familles de temps, pas en pourcentage.
 */
export type TypePluie = "averses" | "pluie" | "orage" | "neige";
export const TYPES_PLUIE: TypePluie[] = ["averses", "pluie", "orage", "neige"];
export const LIBELLE_TYPE_PLUIE: Record<TypePluie, string> = { averses: "Bruine ou averses", pluie: "Pluie", orage: "Orage", neige: "Neige" };
/** Les deux premiers chiffres du pictogramme OpenWeather : 09 bruine et averses, 10 pluie, 11 orage, 13 neige. Tout le reste (soleil, nuages, brume) n'est pas de la pluie. */
const FAMILLE_PICTO: Record<string, TypePluie> = { "09": "averses", "10": "pluie", "11": "orage", "13": "neige" };
export const typePluie = (icone: unknown): TypePluie | null => (typeof icone === "string" ? FAMILLE_PICTO[icone.slice(0, 2)] ?? null : null);
export type ReglageJardin = {
  position: PositionJardin;
  /** La saison du jardin, « MM-JJ » des deux côtés, bornes comprises ; elle peut passer le 31 décembre. null tant qu'elle n'est pas saisie. */
  saison: { du: string; au: string } | null;
  /** Fermer le jardin quand la prévision du service annonce l'un de ces temps */
  pluie: { actif: boolean; types: TypePluie[] };
  /** Les services que le restaurateur a rouverts à la main malgré la pluie annoncée */
  malgrePluie: { jour: string; service: ServiceResa }[];
};
/**
 * Valeurs de départ : jardin ouvert (comme avant), fermeture par la pluie éteinte. Quand on l'allume, toutes les
 * familles de pluie ferment le jardin : le pictogramme ne dit pas si la pluie est faible ou forte, on ne peut donc pas
 * promettre une table dehors dès qu'une pluie est annoncée. Le restaurateur décoche ce qu'il accepte (la bruine, par exemple).
 */
export const jardinDefaut = (): ReglageJardin => ({ position: "ouvert", saison: null, pluie: { actif: false, types: [...TYPES_PLUIE] }, malgrePluie: [] });
/** La prévision d'un service, telle que la table meteo_daily la garde */
export type PrevisionService = { icone: string; description: string };
/** Les prévisions d'une période (bornes comprises), par « AAAA-MM-JJ|service ». `lue` est faux quand la lecture a échoué : le jardin suit alors sa position. */
export type PrevisionsJardin = { du: string; au: string; lue: boolean; services: Record<string, PrevisionService> };
export const clePrevision = (jour: string, service: ServiceResa) => `${jour}|${service}`;
/**
 * Au-delà de cet âge, une prévision ne décide plus rien. La prise se fait une fois par jour, le matin : 36 heures
 * laissent passer une prise manquée jusqu'au soir du lendemain, pas davantage. Une prévision plus vieille (la tâche
 * est en panne) est écartée, et le jardin suit alors sa position, comme pour un jour sans prévision.
 */
export const AGE_MAX_PREVISION_HEURES = 36;
/** Une prévision dont on connaît la date de prise, assez récente pour qu'on s'y fie. Sans date lisible : non. */
export function previsionFraiche(maj: unknown, maintenant: Date): boolean {
  const t = typeof maj === "string" ? Date.parse(maj) : NaN;
  return Number.isFinite(t) && maintenant.getTime() - t <= AGE_MAX_PREVISION_HEURES * 3600000;
}
/**
 * Les prévisions sans les jours passés : pour un jour écoulé, la base ne garde que la dernière prévision, jamais le
 * temps qu'il a fait. Le cahier d'un jour passé ne montre donc que le réglage et la saison du jardin.
 */
export function sansPrevisionsPassees(p: PrevisionsJardin | undefined, aujourdhui: string): PrevisionsJardin | undefined {
  if (!p) return p;
  return { ...p, services: Object.fromEntries(Object.entries(p.services).filter(([cle]) => cle.slice(0, 10) >= aujourdhui)) };
}
/** La prise du matin couvre toujours aujourd'hui et les trois jours suivants, midi et soir ; le dernier jour de l'horizon dépend de l'heure de la prise. */
export const JOURS_PREVISION_ATTENDUE = 3;

const JOUR_MOIS = /^\d{2}-\d{2}$/;
/** « MM-JJ » d'un vrai jour du calendrier (le 29 février compris) */
export const estJourMois = (s: unknown): s is string => typeof s === "string" && JOUR_MOIS.test(s) && estJour(`2024-${s}`);
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** « 05-01 » → « 1er mai » */
export const jourMoisEnClair = (jm: string): string => `${Number(jm.slice(3)) === 1 ? "1er" : Number(jm.slice(3))} ${MOIS[Number(jm.slice(0, 2)) - 1] ?? ""}`;
/** Ce jour tombe-t-il dans la saison ? Une saison qui passe le 31 décembre (du 1er novembre au 31 mars) se lit en deux morceaux. */
export function dansSaison(jour: string, saison: { du: string; au: string }): boolean {
  const jm = jour.slice(5);
  return saison.du <= saison.au ? jm >= saison.du && jm <= saison.au : jm >= saison.du || jm <= saison.au;
}

/**
 * Le réglage du jardin remis d'aplomb. Un ancien réglage (`jardinOuvert` vrai ou faux, sans `jardin`) se lit sans
 * perte : vrai = Ouvert, faux = Fermé. « Selon la saison » sans ses deux dates ne tient pas debout : l'écran et le
 * serveur le refusent à l'enregistrement, et s'il arrivait quand même jusqu'ici le jardin reste ouvert.
 */
export function lireJardin(brut: unknown, ancien?: unknown): ReglageJardin {
  const d = jardinDefaut();
  if (!brut || typeof brut !== "object") {
    if (typeof ancien === "boolean") d.position = ancien ? "ouvert" : "ferme";
    return d;
  }
  const b = brut as Record<string, unknown>;
  const s = (b.saison ?? {}) as Record<string, unknown>;
  if (estJourMois(s.du) && estJourMois(s.au)) d.saison = { du: s.du, au: s.au };
  if (b.position === "ferme" || (b.position === "saison" && d.saison)) d.position = b.position;
  const p = (b.pluie ?? {}) as Record<string, unknown>;
  d.pluie.actif = p.actif === true;
  if (Array.isArray(p.types)) {
    const types = TYPES_PLUIE.filter((t) => (p.types as unknown[]).includes(t));
    // Aucune famille cochée ne voudrait rien dire : on reprend la liste de départ
    if (types.length > 0) d.pluie.types = types;
  }
  if (Array.isArray(b.malgrePluie)) {
    const vus = new Set<string>();
    d.malgrePluie = b.malgrePluie
      .map((x) => (x ?? {}) as Record<string, unknown>)
      .filter((x) => estJour(x.jour) && (x.service === "midi" || x.service === "soir"))
      .map((x) => ({ jour: x.jour as string, service: x.service as ServiceResa }))
      .filter((x) => { const cle = clePrevision(x.jour, x.service); if (vus.has(cle)) return false; vus.add(cle); return true; })
      .sort((x, y) => x.jour.localeCompare(y.jour) || x.service.localeCompare(y.service))
      .slice(-60);
  }
  return d;
}

export type RaisonJardin = "ouvert" | "malgre_pluie" | "ferme" | "hors_saison" | "pluie";
/** `motif` : la raison en clair quand il y a quelque chose à dire (jardin fermé, ou rouvert malgré la pluie) ; vide sinon */
export type EtatJardin = { ouvert: boolean; raison: RaisonJardin; motif: string };
const ANNONCE: Record<TypePluie, string> = { averses: "pluie annoncée", pluie: "pluie annoncée", orage: "orage annoncé", neige: "neige annoncée" };
/**
 * LA règle du jardin : sert-il ce jour-là, sur ce service, et pourquoi. Tout ce qui a besoin de le savoir passe par
 * ici (places et tuiles du cahier, alertes de la fiche, proposition de table, réservation en ligne).
 * Dans l'ordre : la position (fermé, ou hors saison) ; puis la pluie, seulement si l'option est allumée et qu'une
 * prévision existe pour ce service (sans prévision, le jardin suit sa position) ; un service rouvert à la main
 * malgré la pluie reste ouvert.
 */
export function jardinDu(jour: string, service: ServiceResa, r: Pick<ReglagesResa, "jardin" | "previsions">): EtatJardin {
  const j = r.jardin;
  if (j.position === "ferme") return { ouvert: false, raison: "ferme", motif: "réglage du cahier" };
  if (j.position === "saison" && j.saison && !dansSaison(jour, j.saison)) {
    return { ouvert: false, raison: "hors_saison", motif: `hors saison (ouvert du ${jourMoisEnClair(j.saison.du)} au ${jourMoisEnClair(j.saison.au)})` };
  }
  const prevision = j.pluie.actif ? r.previsions?.services[clePrevision(jour, service)] : undefined;
  const type = prevision ? typePluie(prevision.icone) : null;
  if (!prevision || !type || !j.pluie.types.includes(type)) return { ouvert: true, raison: "ouvert", motif: "" };
  const annonce = `${ANNONCE[type]}${prevision.description ? ` (${prevision.description})` : ""}`;
  if (j.malgrePluie.some((x) => x.jour === jour && x.service === service)) return { ouvert: true, raison: "malgre_pluie", motif: `ouvert à la main malgré la météo : ${annonce}` };
  return { ouvert: false, raison: "pluie", motif: annonce };
}
/**
 * La météo devait décider du jardin sur ce service, et elle manque : l'option pluie est allumée, le jardin sert
 * d'après son réglage et sa saison, le jour est de ceux que la prise du matin couvre toujours, et aucune prévision
 * n'est là (lecture en échec, prévision trop vieille, tâche arrêtée). Le jardin suit alors son réglage : le cahier le dit.
 */
export function meteoManquante(jour: string, service: ServiceResa, r: Pick<ReglagesResa, "jardin" | "previsions">, aujourdhui: string): boolean {
  if (!r.jardin.pluie.actif || jour < aujourdhui || jour > decalerJour(aujourdhui, JOURS_PREVISION_ATTENDUE)) return false;
  if (!jardinDu(jour, service, { jardin: r.jardin }).ouvert) return false;
  return !r.previsions?.services[clePrevision(jour, service)];
}
/**
 * Rouvrir à la main un service malgré la pluie annoncée, ou y renoncer. Les jours passés sortent de la liste au passage.
 */
export function forcerJardin(j: ReglageJardin, jour: string, service: ServiceResa, ouvrir: boolean, aujourdhui: string): ReglageJardin {
  const reste = j.malgrePluie.filter((x) => x.jour >= aujourdhui && !(x.jour === jour && x.service === service));
  return lireJardin({ ...j, malgrePluie: ouvrir ? [...reste, { jour, service }] : reste });
}

const zonesDefaut = (): Record<ZoneResa, EtatZone> => ({ salle: "en_ligne", pergolas: "en_ligne", jardin: "main" });
export const enLigneDefaut = (): ReglagesEnLigne => ({ zones: { midi: zonesDefaut(), soir: zonesDefaut() }, confirmationAuto: 6, avanceMaxJours: 31, delaiMinutes: 30, ouvert: false, emails: false, rappel: false });
/** Tailles de groupe pour la durée d'une table */
export const TRANCHES: { min: number; libelle: string }[] = [
  { min: 1, libelle: "1 à 2" }, { min: 3, libelle: "3 à 4" }, { min: 5, libelle: "5 à 6" }, { min: 7, libelle: "7 à 8" }, { min: 9, libelle: "9 à 10" }, { min: 11, libelle: "11 et plus" },
];
export const DUREES_DEFAUT = [105, 120, 150, 180, 180, 180];
export const trancheDe = (couverts: number): number => Math.max(0, TRANCHES.findLastIndex((t) => couverts >= t.min));
/**
 * Un créneau peut sortir de la règle du service : fermé à la réservation en ligne, moins de couverts par
 * réservation, moins de couverts au total, d'autres durées de table. null = comme le service.
 */
export type ReglageCreneau = { enLigne: boolean; maxResa: number | null; maxCouverts: number | null; durees: (number | null)[] };

export const PAS_POSSIBLES = [5, 10, 15, 20, 25, 30];
/** Plafonds des réglages chiffrés, les mêmes à l'écran et au serveur */
export const PLAFOND = { maxParCreneau: 500, groupeMax: 200, places: 1000 };
export const HORAIRES: Record<ServiceResa, { debut: string; fin: string }> = {
  midi: { debut: "12:00", fin: "14:00" },
  soir: { debut: "19:00", fin: "22:00" },
};
/** Un créneau tous les quarts d'heure */
export const PAS_MINUTES = 15;

/** Réglages de départ : les horaires habituels, ouvert tous les jours sauf les jours de fermeture de l'établissement */
export function reglagesDefaut(joursFermeture: number[] = []): ReglagesResa {
  return {
    horaires: { midi: { ...HORAIRES.midi }, soir: { ...HORAIRES.soir } },
    ouverture: Array.from({ length: 7 }, (_, j) => ({ midi: !joursFermeture.includes(j), soir: !joursFermeture.includes(j) })),
    pas: PAS_MINUTES, maxParCreneau: null, groupeMax: null, fermetures: [], exceptions: [], placesPergolas: null,
    obligatoires: { ...OBLIGATOIRES_DEFAUT }, jardin: jardinDefaut(), durees: [...DUREES_DEFAUT], maxParReservation: null, retardMinutes: 15, raccourcis: [...RACCOURCIS_DEPART], suites: suitesDefaut(), donnees: donneesDefaut(), creneaux: { midi: {}, soir: {} }, enLigne: enLigneDefaut(), telephoneRestaurant: "", habitues: NIVEAUX_DEPART.map((x) => ({ ...x })), ordreZones: lireOrdreZones(null), regrouperServices: true, heuresTables: [], modifs: {},
  };
}

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
/** Une vraie date du calendrier : le 31 février est lu par le moteur comme un jour de mars, d'où la relecture à l'identique */
export const estJour = (s: unknown): s is string => {
  if (typeof s !== "string" || !JOUR.test(s)) return false;
  const t = Date.parse(`${s}T12:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
};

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

export const minutes = (heure: string) => Number(heure.slice(0, 2)) * 60 + Number(heure.slice(3, 5));
const enHeure = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Les créneaux proposés pour un service : 12:00, 12:15, … 14:00. Avec un jour, les horaires d'une exception s'appliquent. */
export function creneaux(service: ServiceResa, reglages?: ReglagesResa, jour?: string): string[] {
  const { debut, fin } = reglages && jour ? reglesDu(jour, service, reglages) : (reglages?.horaires ?? HORAIRES)[service];
  const pas = reglages?.pas ?? PAS_MINUTES;
  const sortie: string[] = [];
  for (let m = minutes(debut); m <= minutes(fin); m += pas) sortie.push(enHeure(m));
  return sortie;
}

const entierOuNul = (v: unknown, min: number, max: number): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

/**
 * Réglages lus de la base ou reçus de l'écran, remis d'aplomb : tout ce qui manque ou ne tient pas debout
 * (heure illisible, fin avant le début, fermeture à l'envers) reprend la valeur de départ ou est écarté.
 */
export function lireReglages(brut: unknown, joursFermeture: number[] = []): ReglagesResa {
  const d = reglagesDefaut(joursFermeture);
  if (!brut || typeof brut !== "object") return d;
  const b = brut as Record<string, unknown>;
  const horaires = (b.horaires ?? {}) as Record<string, { debut?: unknown; fin?: unknown } | undefined>;
  const borne: Record<ServiceResa, [string, string]> = { midi: ["00:00", "15:59"], soir: ["16:00", "23:59"] };
  // Chaque service reste de son côté de 16 h : c'est l'heure qui dit si une réservation est du midi ou du soir
  const plage = (s: ServiceResa, a: unknown, z: unknown): { debut: string; fin: string } | null => {
    const debut = lireHeure(a), fin = lireHeure(z);
    return debut && fin && debut <= fin && debut >= borne[s][0] && fin <= borne[s][1] ? { debut, fin } : null;
  };
  for (const s of ["midi", "soir"] as ServiceResa[]) {
    const p = plage(s, horaires[s]?.debut, horaires[s]?.fin);
    if (p) d.horaires[s] = p;
  }
  if (Array.isArray(b.ouverture) && b.ouverture.length === 7) {
    d.ouverture = b.ouverture.map((o, j) => {
      const x = (o ?? {}) as Record<string, unknown>;
      return { midi: typeof x.midi === "boolean" ? x.midi : d.ouverture[j].midi, soir: typeof x.soir === "boolean" ? x.soir : d.ouverture[j].soir };
    });
  }
  if (PAS_POSSIBLES.includes(Number(b.pas))) d.pas = Number(b.pas);
  d.maxParCreneau = entierOuNul(b.maxParCreneau, 1, PLAFOND.maxParCreneau);
  d.groupeMax = entierOuNul(b.groupeMax, 2, PLAFOND.groupeMax);
  if (Array.isArray(b.fermetures)) {
    d.fermetures = b.fermetures
      .map((f) => (f ?? {}) as Record<string, unknown>)
      .filter((f) => estJour(f.du) && estJour(f.au))
      .map((f) => ({ du: f.du as string, duService: serviceOu(f.duService, "midi"), au: f.au as string, auService: serviceOu(f.auService, "soir"), motif: typeof f.motif === "string" ? f.motif.trim().slice(0, 80) : "" }))
      .filter((f) => !fermetureALEnvers(f))
      .sort((x, y) => cleService(x.du, x.duService).localeCompare(cleService(y.du, y.duService)))
      // Au-delà de la limite, ce sont les plus anciennes qui tombent
      .slice(-60);
  }
  if (Array.isArray(b.exceptions)) {
    d.exceptions = b.exceptions
      .map((e) => (e ?? {}) as Record<string, unknown>)
      .filter((e) => estJour(e.du) && estJour(e.au) && (e.du as string) <= (e.au as string) && (e.service === "midi" || e.service === "soir"))
      .map((e) => {
        const service = e.service as ServiceResa, ferme = e.ferme === true;
        const p = ferme ? null : plage(service, e.debut, e.fin);
        return {
          du: e.du as string, au: e.au as string, service, ferme, debut: p?.debut ?? null, fin: p?.fin ?? null,
          maxParCreneau: ferme ? null : entierOuNul(e.maxParCreneau, 1, PLAFOND.maxParCreneau),
          motif: typeof e.motif === "string" ? e.motif.trim().slice(0, 80) : "",
        };
      })
      .sort((x, y) => x.du.localeCompare(y.du) || x.service.localeCompare(y.service))
      .slice(-100);
  }
  d.placesPergolas = entierOuNul(b.placesPergolas, 1, PLAFOND.places);
  d.jardin = lireJardin(b.jardin, b.jardinOuvert);
  if (b.obligatoires && typeof b.obligatoires === "object") {
    const o = b.obligatoires as Record<string, unknown>;
    for (const cle of Object.keys(OBLIGATOIRES_DEFAUT) as (keyof Obligatoires)[]) if (typeof o[cle] === "boolean") d.obligatoires[cle] = o[cle] as boolean;
  }
  const duree = (v: unknown) => entierOuNul(v, 15, 480);
  // Des durées enregistrées avec moins de tranches (l'ancienne « 7 et plus ») : les suivantes reprennent la dernière
  const etendre = (brut: unknown[]) => DUREES_DEFAUT.map((_, i) => duree(brut[Math.min(i, brut.length - 1)]));
  if (Array.isArray(b.durees) && b.durees.length > 0) { const lues = etendre(b.durees); d.durees = DUREES_DEFAUT.map((defaut, i) => lues[i] ?? defaut); }
  d.maxParReservation = entierOuNul(b.maxParReservation, 1, 200);
  // Absent = le quart d'heure habituel ; null ou 0 = pas de signal de retard
  if (b.retardMinutes !== undefined) d.retardMinutes = entierOuNul(b.retardMinutes, 1, 180);
  d.raccourcis = lireRaccourcis(b.raccourcis);
  d.suites = lireSuites(b.suites);
  d.donnees = lireDonnees(b.donnees);
  if (b.enLigne && typeof b.enLigne === "object") {
    const e = b.enLigne as Record<string, unknown>, z = (e.zones ?? {}) as Record<string, Record<string, unknown> | undefined>;
    for (const s of ["midi", "soir"] as ServiceResa[]) for (const zone of ZONES) { const v = z[s]?.[zone]; if (ETATS_ZONE.includes(v as EtatZone)) d.enLigne.zones[s][zone] = v as EtatZone; }
    if (e.confirmationAuto !== undefined) d.enLigne.confirmationAuto = entierOuNul(e.confirmationAuto, 1, PLAFOND.groupeMax);
    if (e.avanceMaxJours !== undefined) d.enLigne.avanceMaxJours = entierOuNul(e.avanceMaxJours, 1, 365) ?? d.enLigne.avanceMaxJours;
    if (e.delaiMinutes !== undefined) d.enLigne.delaiMinutes = e.delaiMinutes === 0 ? 0 : entierOuNul(e.delaiMinutes, 0, 1440) ?? d.enLigne.delaiMinutes;
    // Seul un « vrai » franc ouvre au public ou envoie des e-mails : toute autre valeur laisse fermé
    d.enLigne.ouvert = e.ouvert === true;
    d.enLigne.emails = e.emails === true;
    d.enLigne.rappel = e.rappel === true;
  }
  // Un numéro illisible ne se garde pas : la page dirait « appelez-nous au » suivi de n'importe quoi
  d.telephoneRestaurant = normaliserTelephone(b.telephoneRestaurant) ?? "";
  if (b.habitues !== undefined) d.habitues = lireNiveaux(b.habitues);
  d.ordreZones = lireOrdreZones(b.ordreZones);
  d.regrouperServices = b.regrouperServices !== false;
  d.heuresTables = lireHeuresTables(b.heuresTables);
  d.modifs = lireModifs(b.modifs);
  const parService = (b.creneaux ?? {}) as Record<string, unknown>;
  for (const s of ["midi", "soir"] as ServiceResa[]) {
    const brutS = parService[s];
    if (!brutS || typeof brutS !== "object") continue;
    for (const [cle, valeur] of Object.entries(brutS as Record<string, unknown>).slice(0, 200)) {
      const heure = lireHeure(cle), c = (valeur ?? {}) as Record<string, unknown>;
      if (!heure || serviceDe(heure) !== s) continue;
      const regle: ReglageCreneau = {
        enLigne: c.enLigne !== false, maxResa: entierOuNul(c.maxResa, 1, 200), maxCouverts: entierOuNul(c.maxCouverts, 1, PLAFOND.maxParCreneau),
        durees: Array.isArray(c.durees) && c.durees.length > 0 ? etendre(c.durees) : DUREES_DEFAUT.map(() => null),
      };
      // Un créneau qui ne change rien ne se garde pas
      if (!regle.enLigne || regle.maxResa != null || regle.maxCouverts != null || regle.durees.some((x) => x != null)) d.creneaux[s][heure] = regle;
    }
    // Un réglage dont l'heure n'est plus un créneau proposé (écart ou horaires changés) ne se garde pas
    const proposes = new Set(creneaux(s, d));
    for (const h of Object.keys(d.creneaux[s])) if (!proposes.has(h)) delete d.creneaux[s][h];
  }
  return d;
}

export type ReglesCreneau = { enLigne: boolean; maxResa: number | null; maxCouverts: number | null; durees: number[] };
/**
 * Ce qui vaut pour un créneau un jour donné : le réglage du créneau s'il existe, sinon celui du service.
 * Une exception datée qui fixe une limite de couverts remplace celle du service ; face à la limite propre
 * d'un créneau, c'est la plus stricte des deux qui vaut.
 */
export function reglesCreneau(jour: string, service: ServiceResa, heure: string, r: ReglagesResa): ReglesCreneau {
  const c = r.creneaux[service]?.[heure], e = exceptionDu(jour, service, r);
  const ex = e && !e.ferme ? e.maxParCreneau : null;
  return {
    enLigne: c?.enLigne ?? true,
    maxResa: c?.maxResa ?? r.maxParReservation,
    maxCouverts: ex != null && c?.maxCouverts != null ? Math.min(ex, c.maxCouverts) : ex ?? c?.maxCouverts ?? r.maxParCreneau,
    durees: r.durees.map((d, i) => c?.durees[i] ?? d),
  };
}
/** Heure à laquelle la table est censée se libérer (passé minuit, l'heure repart de 00:00) */
export const finPrevue = (heure: string, minutesDeTable: number): string => enHeure((minutes(heure) + minutesDeTable) % 1440);
/** 135 → « 2h15 » */
export const dureeTexte = (m: number): string => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
/** Une réservation encore attendue dont l'heure est dépassée du délai réglé */
/**
 * Le créneau dans lequel tombe une heure d'arrivée (client de passage) : le dernier créneau proposé avant elle,
 * s'il date de moins d'un écart ; sinon l'heure elle-même (avant l'ouverture, après le dernier créneau).
 */
export function creneauEnCours(heure: string, jour: string, r: ReglagesResa): string {
  const dernier = creneaux(serviceDe(heure), r, jour).filter((h) => h <= heure).pop();
  return dernier && minutes(heure) - minutes(dernier) < r.pas ? dernier : heure;
}
export function enRetard(r: Pick<Reservation, "jour" | "heure" | "statut">, jour: string, heureActuelle: string, reglages: ReglagesResa): boolean {
  if (reglages.retardMinutes == null || !ATTENDUS.includes(r.statut)) return false;
  // En minutes depuis l'heure réservée, pour qu'une réservation tardive reste signalée passé minuit
  const ecart = Math.round((Date.parse(`${jour}T12:00:00Z`) - Date.parse(`${r.jour}T12:00:00Z`)) / 60000) + minutes(heureActuelle) - minutes(r.heure);
  return ecart >= reglages.retardMinutes && ecart < 1440;
}

/** L'exception qui vaut pour ce service ce jour-là ; si plusieurs se recouvrent, la période la plus courte l'emporte */
export function exceptionDu(jour: string, service: ServiceResa, r: ReglagesResa): ExceptionResa | null {
  const duree = (e: ExceptionResa) => Date.parse(`${e.au}T12:00:00Z`) - Date.parse(`${e.du}T12:00:00Z`);
  let trouvee: ExceptionResa | null = null;
  for (const e of r.exceptions) {
    if (e.service !== service || jour < e.du || jour > e.au) continue;
    if (!trouvee || duree(e) <= duree(trouvee)) trouvee = e;
  }
  return trouvee;
}

export type ReglesService = { ouvert: boolean; motif: string; debut: string; fin: string; maxParCreneau: number | null; exception: ExceptionResa | null };

/**
 * Ce qui vaut pour un service un jour donné. Dans l'ordre : la fermeture exceptionnelle (tout le restaurant),
 * puis l'exception sur ce service, puis la semaine type.
 */
export function reglesDu(jour: string, service: ServiceResa, r: ReglagesResa): ReglesService {
  const base = { ...r.horaires[service], maxParCreneau: r.maxParCreneau };
  const f = fermetureDu(jour, service, r);
  if (f) return { ...base, ouvert: false, motif: f.motif ? `fermeture exceptionnelle (${f.motif})` : "fermeture exceptionnelle", exception: null };
  const e = exceptionDu(jour, service, r);
  const nom = service === "midi" ? "le midi" : "le soir";
  if (e?.ferme) return { ...base, ouvert: false, motif: `fermé ${nom} ce jour-là${e.motif ? ` (${e.motif})` : ""}`, exception: e };
  if (e) return { ouvert: true, motif: "", debut: e.debut ?? base.debut, fin: e.fin ?? base.fin, maxParCreneau: e.maxParCreneau ?? base.maxParCreneau, exception: e };
  const jourSemaine = new Date(`${jour}T12:00:00Z`).getUTCDay();
  if (!r.ouverture[jourSemaine]?.[service]) return { ...base, ouvert: false, motif: `fermé ${nom} ce jour-là`, exception: null };
  return { ...base, ouvert: true, motif: "", exception: null };
}

const serviceOu = (v: unknown, defaut: ServiceResa): ServiceResa => (v === "midi" || v === "soir" ? v : defaut);
export const debutFermeture = (f: Pick<Fermeture, "duService">): ServiceResa => f.duService ?? "midi";
export const finFermeture = (f: Pick<Fermeture, "auService">): ServiceResa => f.auService ?? "soir";
/** Un service dans le calendrier, à comparer comme du texte : le midi d'un jour passe avant son soir */
const cleService = (jour: string, s: ServiceResa): string => `${jour} ${s === "midi" ? 0 : 1}`;
const cleDebut = (f: Fermeture) => cleService(f.du, debutFermeture(f)), cleFin = (f: Fermeture) => cleService(f.au, finFermeture(f));
/** Elle finit avant de commencer : un jour d'avant, ou le midi d'un jour où elle commence le soir. Le même service aux deux bouts est permis. */
export const fermetureALEnvers = (f: Fermeture): boolean => cleFin(f) < cleDebut(f);
/** LA règle d'une fermeture exceptionnelle : ce service de ce jour est-il fermé par elle ? */
export function fermetureCouvre(f: Fermeture, jour: string, service: ServiceResa): boolean {
  const cle = cleService(jour, service);
  return cleDebut(f) <= cle && cle <= cleFin(f);
}
/** La fermeture exceptionnelle qui couvre ce service, s'il y en a une */
export const fermetureDu = (jour: string, service: ServiceResa, r: Pick<ReglagesResa, "fermetures">): Fermeture | null => r.fermetures.find((f) => fermetureCouvre(f, jour, service)) ?? null;
/** « Le 24 décembre, soir », « Du 24 décembre, soir, au 4 janvier, soir » ; l'année n'y est que si les deux diffèrent d'`annee`. Vide sans ses deux dates. */
export function fermetureEnClair(f: Fermeture, annee?: string): string {
  if (!estJour(f.du) || !estJour(f.au) || fermetureALEnvers(f)) return "";
  const date = (j: string) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC", day: "numeric", month: "long", ...(annee === j.slice(0, 4) || annee === undefined ? {} : { year: "numeric" }) });
  const de = debutFermeture(f), a = finFermeture(f);
  if (f.du === f.au) return `Le ${date(f.du)}, ${de === a ? `${de} seulement` : "toute la journée"}`;
  return `Du ${date(f.du)}, ${de}, au ${date(f.au)}, ${a}`;
}
/** Ce qui empêche d'enregistrer des fermetures, en une phrase, à l'écran comme sur le serveur ; null si tout est en règle */
export function verifierFermetures(brut: unknown): string | null {
  if (!Array.isArray(brut)) return "Les fermetures exceptionnelles sont illisibles.";
  for (const b of brut) {
    const f = (b ?? {}) as Fermeture;
    if (!estJour(f.du) || !estJour(f.au)) return "Une fermeture exceptionnelle n'a pas ses deux dates.";
    for (const s of [f.duService, f.auService] as unknown[]) if (s !== undefined && s !== "midi" && s !== "soir") return "Une fermeture exceptionnelle a un service illisible : choisissez Midi ou Soir.";
    if (fermetureALEnvers(f)) return f.au < f.du ? "Une fermeture exceptionnelle finit avant de commencer." : "Une fermeture exceptionnelle finit avant de commencer : le même jour, elle ne peut pas aller du soir au midi.";
  }
  return null;
}
/**
 * Une page restée ouverte sur la version d'avant envoie des fermetures sans leurs services, qui vaudraient alors la journée
 * entière. Vrai si l'une d'elles n'en porte pas alors qu'une fermeture enregistrée commence un soir ou finit un midi :
 * l'enregistrer l'élargirait en silence. Sans fermeture au service près en base, « la journée entière » est bien ce que la page montrait.
 */
export function fermeturesElargies(recues: unknown, enregistrees: readonly Fermeture[]): boolean {
  if (!Array.isArray(recues) || !enregistrees.some((f) => debutFermeture(f) === "soir" || finFermeture(f) === "midi")) return false;
  return recues.some((f) => { const x = (f ?? {}) as Partial<Fermeture>; return x.duService === undefined || x.auService === undefined; });
}
/**
 * Ce que l'en-tête du cahier dit d'un jour où une fermeture exceptionnelle ou la semaine type ferme quelque chose : toute la
 * journée, ou le seul service que la fermeture couvre. null : rien à dire d'ici (une exception sur un service a sa propre ligne).
 */
export function fermetureDuJour(jour: string, r: ReglagesResa): string | null {
  const midi = fermetureDu(jour, "midi", r), soir = fermetureDu(jour, "soir", r);
  const motifs = [...new Set([midi?.motif, soir?.motif].filter(Boolean))].join(", "), pourquoi = motifs ? ` (${motifs})` : "";
  if (jourFerme(jour, r)) return midi || soir ? `fermeture exceptionnelle${pourquoi}` : "jour de fermeture";
  return midi || soir ? `fermeture exceptionnelle le ${midi ? "midi" : "soir"}${pourquoi}` : null;
}

/** Le service est-il ouvert ce jour-là ? Sinon, la raison à afficher. */
export function ouverture(jour: string, service: ServiceResa, r: ReglagesResa): { ouvert: true } | { ouvert: false; motif: string } {
  const regles = reglesDu(jour, service, r);
  return regles.ouvert ? { ouvert: true } : { ouvert: false, motif: regles.motif };
}

/** Fermé toute la journée (aucun service, ou fermeture exceptionnelle) */
export const jourFerme = (jour: string, r: ReglagesResa): boolean => !ouverture(jour, "midi", r).ouvert && !ouverture(jour, "soir", r).ouvert;

/** Couverts déjà réservés sur chaque créneau d'un jour (les annulées et pas venues ne comptent pas) */
export function couvertsParCreneau(liste: Reservation[], jour: string, saufId?: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of liste) if (r.jour === jour && r.id !== saufId && compte(r)) m.set(r.heure, (m.get(r.heure) ?? 0) + r.couverts);
  return m;
}

/** À partir de cette part de la limite, un créneau est « presque plein » */
export const SEUIL_PRESQUE_PLEIN = 0.8;
export type Remplissage = "libre" | "presque" | "plein";
/** Où en est un compteur face à sa limite ; sans limite connue, il n'est jamais plein */
export function remplissage(pris: number, limite: number | null): Remplissage {
  if (limite == null) return "libre";
  return pris >= limite ? "plein" : pris >= limite * SEUIL_PRESQUE_PLEIN ? "presque" : "libre";
}
/**
 * Les places d'un service et les zones qu'elles couvrent : l'abri, plus le jardin quand il est ouvert et que ses places
 * sont réglées ; une zone réglée « fermée » sur ce service n'y est pas. Les couverts mis en face doivent venir des mêmes
 * zones (`zoneComptee`), sinon une table au jardin remplirait la salle. Pergolas sans places propres : elles restent avec
 * la salle, qui n'est écartée que si les deux sont fermées. Places à l'abri pas réglées, ou aucune zone à compter :
 * places inconnues (null), et toutes les zones comptent.
 */
export function placesOuvertes(cap: Capacites, jardinOuvert: boolean, etats: Record<ZoneResa, EtatZone>): { places: number | null; zones: ZoneResa[] } {
  const fermee = (z: ZoneResa) => etats[z] === "fermee";
  const zones = ZONES.filter((z) => cap[z] != null && (z === "jardin" ? jardinOuvert && !fermee(z) : z === "salle" && cap.pergolas == null ? !(fermee("salle") && fermee("pergolas")) : !fermee(z)));
  if (cap.salle == null || zones.length === 0) return { places: null, zones: [...ZONES] };
  return { places: zones.reduce((n, z) => n + (cap[z] ?? 0), 0), zones };
}
/**
 * Une réservation en une ligne, telle qu'on la relit au client : « 4 couverts, vendredi 26 décembre, 20:00, Salle ».
 * Ce qui n'est pas encore choisi n'y figure pas ; l'année n'est écrite que si ce n'est pas celle d'`aujourdhui`.
 */
export function resumeReservation(r: { couverts: number | null; jour: string | null; heure: string | null; zone: ZoneResa | null; table?: string }, aujourdhui: string): string {
  const jour = r.jour ? new Date(`${r.jour}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", ...(r.jour.slice(0, 4) === aujourdhui.slice(0, 4) ? {} : { year: "numeric" }) }) : null;
  return [
    r.couverts ? `${r.couverts} couvert${r.couverts > 1 ? "s" : ""}` : null, jour, r.heure,
    ouEnBref(r.zone, r.table),
  ].filter(Boolean).join(", ");
}
/**
 * « Salle · 50 + 60 » : la zone et le numéro, sans le mot « table », que l'équipe n'a pas besoin de lire (demande de Paul du
 * 24/12/2026). Sans zone, un numéro seul ne se comprendrait pas : le mot reste. null : ni zone ni table.
 */
export function ouEnBref(zone: ZoneResa | null | undefined, table: string | null | undefined): string | null {
  const t = table?.trim(), z = zone ? LIBELLE_ZONE[zone] : null;
  return t ? (z ? `${z} · ${t}` : `table ${t}`) : z;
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

/**
 * Le téléphone du restaurant reçu par l'enregistrement des réglages, face à celui déjà enregistré (règle pure du PUT) :
 * pas envoyé, l'ancien reste ; vide, il est effacé ; lisible, il est gardé sous une seule écriture ; illisible, c'est
 * refusé (un numéro mal tapé ne doit pas disparaître en silence des pages et des e-mails).
 */
export function fusionnerTelephoneRestaurant(avant: string, recu: unknown): { valeur: string } | { erreur: string } {
  if (recu === undefined) return { valeur: avant };
  if (recu === null || (typeof recu === "string" && !recu.trim())) return { valeur: "" };
  const tel = normaliserTelephone(recu);
  return tel ? { valeur: tel } : { erreur: "Téléphone du restaurant : ce numéro n'est pas reconnu. Rien n'est enregistré." };
}

/** +33612345678 → 06 12 34 56 78 ; un numéro étranger reste tel quel */
export function afficherTelephone(tel: string | null | undefined): string {
  if (!tel) return "";
  const m = /^\+33(\d{9})$/.exec(tel);
  if (!m) return tel;
  return `0${m[1]}`.replace(/(\d{2})(?=\d)/g, "$1 ");
}

/** Une réservation annulée, pas venue ou en liste d'attente ne prend pas de place ; une demande en attente, si */
export const compte = (r: Pick<Reservation, "statut">) => r.statut !== "annulee" && r.statut !== "no_show" && r.statut !== "liste_attente";

export type TotalService = { reservations: number; couverts: number; attendus: number; arrives: number; salle: number; pergolas: number; jardin: number };

/** Couverts d'un service : ceux qui comptent, ceux encore attendus, ceux déjà là, et leur répartition par zone (sans zone = salle) */
export function totalService(liste: Reservation[], service: ServiceResa): TotalService {
  const t: TotalService = { reservations: 0, couverts: 0, attendus: 0, arrives: 0, salle: 0, pergolas: 0, jardin: 0 };
  for (const r of liste) {
    if (r.service !== service || !compte(r)) continue;
    t.reservations += 1;
    t.couverts += r.couverts;
    if (VENUS.includes(r.statut)) t.arrives += r.couverts; else t.attendus += r.couverts;
    if (r.zone === "jardin") t.jardin += r.couverts; else if (r.zone === "pergolas") t.pergolas += r.couverts; else t.salle += r.couverts;
  }
  return t;
}

/**
 * Places par zone à partir des places à l'abri (salle et pergolas ensemble, la valeur d'Objectifs) et du réglage
 * des pergolas. Tant que les pergolas ne sont pas comptées à part, tout l'abri est « la salle ».
 */
export function repartirPlaces(abri: number | null, jardin: number | null, pergolas: number | null): Capacites {
  const separe = abri != null && pergolas != null && pergolas < abri;
  return { salle: separe ? abri - pergolas : abri, pergolas: separe ? pergolas : null, jardin };
}

export type Occupation = { zone: ZoneResa; pris: number; places: number | null };
/** Couverts face aux places, zone par zone ; sans places propres, les pergolas se comptent avec la salle */
export function occupation(t: TotalService, cap: Capacites): Occupation[] {
  const separe = cap.pergolas != null;
  const zones: Occupation[] = [{ zone: "salle", pris: separe ? t.salle : t.salle + t.pergolas, places: cap.salle }];
  if (separe) zones.push({ zone: "pergolas", pris: t.pergolas, places: cap.pergolas });
  zones.push({ zone: "jardin", pris: t.jardin, places: cap.jardin });
  return zones;
}
/**
 * Une zone telle qu'on la lit sous une tuile : « Salle 12 / 40 ». Le jardin ouvert est donné avec ses places
 * (la capacité d'été) ; fermé, il ne compte pas (la capacité d'hiver) et n'apparaît que si des couverts y sont
 * déjà placés, avec la mention « fermé ». null = rien à écrire.
 */
export function texteZone(z: Occupation, jardin: Pick<EtatJardin, "ouvert">): string | null {
  if (z.zone !== "jardin") return `${LIBELLE_ZONE[z.zone]} ${z.pris}${z.places != null ? ` / ${z.places}` : ""}`;
  if (!jardin.ouvert) return z.pris > 0 ? `Jardin ${z.pris} (fermé)` : null;
  return z.places != null ? `Jardin ${z.pris} / ${z.places}` : z.pris > 0 ? `Jardin ${z.pris}` : null;
}
/** La ligne d'occupation où tombe une réservation de cette zone */
export const zoneComptee = (zone: ZoneResa | null, cap: Capacites): ZoneResa => (zone === "jardin" ? "jardin" : zone === "pergolas" && cap.pergolas != null ? "pergolas" : "salle");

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
  prenom?: unknown; civilite?: unknown; pris_par?: unknown; jardin_souhaite?: unknown;
};

/** Un client de passage : pris sur place et déjà là (arrivé, assis…). Lui seul échappe aux champs obligatoires. */
export const estPassage = (origine: unknown, statut: unknown) => origine === "sur_place" && VENUS.includes(statut as StatutResa);

/**
 * Le premier champ obligatoire resté vide, en clair ; null si tout y est. `v` porte les valeurs telles qu'elles
 * seront enregistrées (null = vide). Un client de passage n'a rien à fournir (voir estPassage) ; une réservation
 * prise au comptoir pour plus tard, si.
 * Avec `seulementPresents`, seuls les champs présents dans `v` sont contrôlés (modification partielle).
 */
export function champManquant(v: Record<string, unknown>, o: Obligatoires, passage: boolean, seulementPresents = false): string | null {
  if (passage) return null;
  const regles: [boolean, string, string][] = [
    [o.prenom, "prenom", "Le prénom est obligatoire."], [o.telephone, "telephone", "Le numéro de téléphone est obligatoire."],
    [o.email, "email", "L'adresse e-mail est obligatoire."], [o.prisPar, "pris_par", "Indiquez qui prend la réservation."],
  ];
  for (const [exige, cle, message] of regles) {
    if (!exige || (seulementPresents && !(cle in v))) continue;
    if (v[cle] == null || v[cle] === "") return message;
  }
  return null;
}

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
  if (s.prenom !== undefined) v.prenom = texte(s.prenom, 80);
  if (s.pris_par !== undefined) v.pris_par = texte(s.pris_par, 80);
  if (s.jardin_souhaite !== undefined) v.jardin_souhaite = s.jardin_souhaite === true;
  if (s.civilite !== undefined) {
    if (s.civilite !== null && s.civilite !== "" && !CIVILITES.includes(s.civilite as CiviliteResa)) return { erreur: "La civilité n'est pas reconnue." };
    v.civilite = s.civilite || null;
  }
  if (s.table_label !== undefined) {
    // Pas de coupe en silence : un libellé tronqué désignerait une autre table (« 80 » devenu « 8 »)
    if (typeof s.table_label === "string" && s.table_label.trim().length > 200) return { erreur: "Trop de tables pour une seule réservation." };
    v.table_label = texte(s.table_label, 200);
  }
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
