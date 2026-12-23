import {
  DUREES_DEFAUT, PLAFOND, afficherTelephone, creneaux, estJourMois, lireHeure, normaliserTelephone,
  type CadreReglages, type Capacites, type EtatZone, type ExceptionResa, type Fermeture, type Obligatoires, type PositionJardin,
  type ReglageCreneau, type ReglagesResa, type ServiceResa, type TypePluie, type ZoneResa,
} from "@/lib/reservations";

/**
 * La page des réglages du cahier (/reservations/reglages) : un cadre par sujet, chacun enregistré seul.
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

export type Brouillons = {
  horaires: { horaires: ReglagesResa["horaires"]; ouverture: ReglagesResa["ouverture"] };
  creneaux: { pas: number; maxParCreneau: string; durees: number[]; parCreneau: Record<ServiceResa, Record<string, SaisieCreneau>> };
  places: { salle: string; pergolas: string; jardin: string; position: PositionJardin; saisonDu: string; saisonAu: string; pluieActive: boolean; typesPluie: TypePluie[] };
  zones: { zones: Record<ServiceResa, Record<ZoneResa, EtatZone>> };
  prise: { obligatoires: Obligatoires; maxParReservation: string; groupeMax: string; retard: string };
  exceptions: { exceptions: SaisieException[]; fermetures: Fermeture[] };
  "en-ligne": { ouvert: boolean; emails: boolean; rappel: boolean; confirmationAuto: string; avanceMax: string; delai: string };
  telephone: { tel: string };
};
/** Les réglages enregistrés et les places : ce que les cadres lisent des autres cadres vient toujours d'ici, jamais d'un brouillon voisin */
export type ContexteReglages = { reglages: ReglagesResa; capacites: Capacites };

/** Chaque cadre tel qu'il est enregistré : le point de départ de la saisie, et ce à quoi on la compare */
export function brouillonsDe({ reglages: r, capacites: c }: ContexteReglages): Brouillons {
  return {
    horaires: { horaires: r.horaires, ouverture: r.ouverture },
    creneaux: { pas: r.pas, maxParCreneau: nombre(r.maxParCreneau), durees: r.durees, parCreneau: { midi: saisieDesCreneaux(r.creneaux.midi), soir: saisieDesCreneaux(r.creneaux.soir) } },
    places: {
      salle: nombre(c.salle), pergolas: nombre(c.pergolas), jardin: nombre(c.jardin), position: r.jardin.position,
      // La saison du jardin : un jour et un mois de chaque côté, sans année. Vide tant que le restaurateur ne l'a pas saisie.
      saisonDu: r.jardin.saison?.du ?? "", saisonAu: r.jardin.saison?.au ?? "", pluieActive: r.jardin.pluie.actif, typesPluie: r.jardin.pluie.types,
    },
    zones: { zones: r.enLigne.zones },
    prise: { obligatoires: r.obligatoires, maxParReservation: nombre(r.maxParReservation), groupeMax: nombre(r.groupeMax), retard: nombre(r.retardMinutes) },
    exceptions: { exceptions: r.exceptions.map(exceptionEnSaisie), fermetures: r.fermetures },
    "en-ligne": { ouvert: r.enLigne.ouvert, emails: r.enLigne.emails, rappel: r.enLigne.rappel === true, confirmationAuto: nombre(r.enLigne.confirmationAuto), avanceMax: String(r.enLigne.avanceMaxJours), delai: String(r.enLigne.delaiMinutes) },
    // Le téléphone du restaurant, écrit comme on le lit (« 02 99 … ») ; il est enregistré sous une seule écriture
    telephone: { tel: afficherTelephone(r.telephoneRestaurant) },
  };
}

/** Les créneaux que donnent des horaires et un écart ; aucun si les horaires ne tiennent pas debout */
export function listeCreneaux(s: ServiceResa, horaires: ReglagesResa["horaires"], pas: number, r: ReglagesResa): string[] {
  const debut = lireHeure(horaires[s].debut), fin = lireHeure(horaires[s].fin);
  if (!debut || !fin || debut > fin) return [];
  return creneaux(s, { ...r, horaires: { ...r.horaires, [s]: { debut, fin } }, pas });
}

/** Les réglages créneau par créneau qui comptent, dans un ordre fixe : toucher un créneau puis le remettre comme avant n'est pas un changement */
const creneauxUtiles = (m: Record<string, SaisieCreneau>) => Object.keys(m).sort().filter((h) => !sansEffet(m[h])).map((h) => [h, m[h]]);
/** Le brouillon d'un cadre dit-il la même chose que ce qui est enregistré ? */
export function memeBrouillon<C extends CadreReglages>(cadre: C, a: Brouillons[C], b: Brouillons[C]): boolean {
  const plat = (x: Brouillons[C]): unknown => {
    if (cadre !== "creneaux") return x;
    const c = x as Brouillons["creneaux"];
    return [c.pas, c.maxParCreneau, c.durees, creneauxUtiles(c.parCreneau.midi), creneauxUtiles(c.parCreneau.soir)];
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
export function poserBrouillon<C extends CadreReglages>(s: SaisieReglages, cadre: C, v: Brouillons[C], base: Brouillons, modifs: ReglagesResa["modifs"] | undefined): SaisieReglages {
  if (memeBrouillon(cadre, v, base[cadre])) return retirerBrouillon(s, cadre);
  const actuel = s.brouillons[cadre] as Brouillons[C] | undefined;
  const commence = actuel === undefined || s.vus[cadre] === undefined || memeBrouillon(cadre, actuel, base[cadre]);
  return { brouillons: { ...s.brouillons, [cadre]: v }, vus: commence ? { ...s.vus, [cadre]: modifs?.[cadre]?.le ?? null } : s.vus };
}

/**
 * Le cadre vient d'être enregistré avec `envoye`. Rien n'a été tapé depuis : la saisie est finie. Sinon ce qui a été
 * tapé pendant l'envoi reste à enregistrer, par-dessus ce qui vient de l'être (sa date devient la référence).
 */
export function apresEnregistrement<C extends CadreReglages>(s: SaisieReglages, cadre: C, envoye: Brouillons[C], modifs: ReglagesResa["modifs"] | undefined): SaisieReglages {
  if (s.brouillons[cadre] === undefined) return s;
  if (s.brouillons[cadre] === envoye) return retirerBrouillon(s, cadre);
  return { ...s, vus: { ...s.vus, [cadre]: modifs?.[cadre]?.le ?? null } };
}

/**
 * Ce qui ne tient pas debout dans un cadre est dit avant l'envoi : le serveur, lui, remettrait la valeur de départ
 * sans prévenir. null : le cadre peut partir.
 */
const CONTROLES: { [C in CadreReglages]: (b: Brouillons[C], ctx: ContexteReglages) => string | null } = {
  horaires: (b) => {
    for (const s of SERVICES) {
      const debut = lireHeure(b.horaires[s].debut), fin = lireHeure(b.horaires[s].fin);
      if (!debut || !fin) return `Les horaires du ${LIBELLE[s].toLowerCase()} ne sont pas complets.`;
      if (debut > fin) return `Le ${LIBELLE[s].toLowerCase()} finit avant de commencer.`;
      if (s === "midi" && fin >= "16:00") return "Le dernier créneau du midi doit être avant 16 h.";
      if (s === "soir" && debut < "16:00") return "Le premier créneau du soir doit être à partir de 16 h.";
    }
    return null;
  },
  creneaux: (b, { reglages }) => {
    const v = b.maxParCreneau;
    if (v.trim() && (!entier(v) || Number(v) < 1 || Number(v) > PLAFOND.maxParCreneau)) return `Couverts par créneau : un nombre entier entre 1 et ${PLAFOND.maxParCreneau}.`;
    // Seulement les créneaux encore à l'écran : ce sont les seuls qui partent
    for (const s of SERVICES) for (const h of listeCreneaux(s, reglages.horaires, b.pas, reglages)) {
      const c = b.parCreneau[s][h];
      if (!c) continue;
      for (const [libelle, x, max] of [["par réservation", c.maxResa, 200], ["au total", c.maxCouverts, PLAFOND.maxParCreneau]] as const) {
        if (x.trim() && (!entier(x) || Number(x) < 1 || Number(x) > max)) return `Créneau de ${h} : couverts ${libelle} entre 1 et ${max}, ou vide.`;
      }
    }
    return null;
  },
  places: (b, { capacites }) => {
    for (const [libelle, v] of [["Places en salle", b.salle], ["Places sous les pergolas", b.pergolas], ["Places au jardin", b.jardin]] as const) {
      if (v.trim() && (!entier(v) || Number(v) < 1 || Number(v) > PLAFOND.places)) return `${libelle} : un nombre entier entre 1 et ${PLAFOND.places}.`;
    }
    // Les places servent aussi au taux de remplissage des analyses : elles se changent, elles ne s'effacent pas d'ici
    if (capacites.salle != null && !b.salle.trim()) return "Indiquez le nombre de places en salle.";
    if (capacites.jardin != null && !b.jardin.trim()) return "Indiquez le nombre de places au jardin.";
    if (b.pergolas.trim() && !b.salle.trim()) return "Indiquez aussi les places en salle, sans celles des pergolas.";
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
  exceptions: (b) => {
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
    for (const f of b.fermetures) {
      if (!f.du || !f.au) return "Une fermeture exceptionnelle n'a pas ses deux dates.";
      if (f.au < f.du) return "Une fermeture exceptionnelle finit avant de commencer.";
    }
    return null;
  },
  "en-ligne": (b) => {
    if (!entier(b.avanceMax) || Number(b.avanceMax) < 1 || Number(b.avanceMax) > 365) return "Indiquez entre 1 et 365 jours à l'avance.";
    if (!entier(b.delai) || Number(b.delai) > 1440) return "Indiquez le délai avant le service, en minutes.";
    if (b.confirmationAuto.trim() && (!entier(b.confirmationAuto) || Number(b.confirmationAuto) < 1 || Number(b.confirmationAuto) > PLAFOND.groupeMax)) return `Le nombre de couverts confirmés d'office doit être entre 1 et ${PLAFOND.groupeMax} (vide pour toujours confirmer).`;
    return null;
  },
  telephone: (b) => (b.tel.trim() && !normaliserTelephone(b.tel) ? "Ce numéro n'est pas reconnu." : null),
};
export function controlerCadre<C extends CadreReglages>(cadre: C, b: Brouillons[C], ctx: ContexteReglages): string | null {
  return CONTROLES[cadre](b, ctx);
}

export type CorpsCadre = { reglages: Record<string, unknown>; capacites?: { salle?: number | null; pergolas?: number | null; jardin?: number | null } };
/** Ce que le bouton d'un cadre envoie : ses champs, et rien d'autre */
const CORPS: { [C in CadreReglages]: (b: Brouillons[C], ctx: ContexteReglages) => CorpsCadre } = {
  horaires: (b) => ({ reglages: { horaires: b.horaires, ouverture: b.ouverture } }),
  creneaux: (b, { reglages }) => ({
    reglages: {
      pas: b.pas, maxParCreneau: ouNul(b.maxParCreneau), durees: b.durees,
      // Seuls les créneaux encore proposés partent : changer l'écart ne laisse pas de réglage orphelin
      creneaux: Object.fromEntries(SERVICES.map((s) => [s, Object.fromEntries(listeCreneaux(s, reglages.horaires, b.pas, reglages).filter((h) => b.parCreneau[s][h] && !sansEffet(b.parCreneau[s][h])).map((h) => {
        const c = b.parCreneau[s][h];
        return [h, { enLigne: c.enLigne, maxResa: ouNul(c.maxResa), maxCouverts: ouNul(c.maxCouverts), durees: c.durees }];
      }))])),
    },
  }),
  places: (b, { capacites }) => {
    // Les places ne partent que si elles ont changé ici : elles sont aussi écrites depuis Objectifs, et une page
    // restée ouverte ne doit pas y remettre ses anciens nombres en enregistrant seulement le jardin.
    // Salle et pergolas vont ensemble (Objectifs garde leur somme) ; le jardin part seul.
    const abri = b.salle.trim() !== nombre(capacites.salle) || b.pergolas.trim() !== nombre(capacites.pergolas);
    const jardin = b.jardin.trim() !== nombre(capacites.jardin);
    return {
      reglages: { jardin: { position: b.position, saison: estJourMois(b.saisonDu) && estJourMois(b.saisonAu) ? { du: b.saisonDu, au: b.saisonAu } : null, pluie: { actif: b.pluieActive && b.typesPluie.length > 0, types: b.typesPluie } } },
      ...(abri || jardin ? { capacites: { ...(abri ? { salle: ouNul(b.salle), pergolas: ouNul(b.pergolas) } : {}), ...(jardin ? { jardin: ouNul(b.jardin) } : {}) } } : {}),
    };
  },
  zones: (b) => ({ reglages: { enLigne: { zones: b.zones } } }),
  prise: (b) => ({ reglages: { obligatoires: b.obligatoires, maxParReservation: ouNul(b.maxParReservation), groupeMax: ouNul(b.groupeMax), retardMinutes: ouNul(b.retard) } }),
  exceptions: (b) => ({
    reglages: {
      exceptions: b.exceptions.map((e) => ({ du: e.du, au: e.au, service: e.service, ferme: e.ferme, debut: e.ferme ? null : e.debut || null, fin: e.ferme ? null : e.fin || null, maxParCreneau: !e.ferme && e.max.trim() ? Number(e.max) : null, motif: e.motif })),
      fermetures: b.fermetures,
    },
  }),
  "en-ligne": (b) => ({ reglages: { enLigne: { ouvert: b.ouvert, emails: b.emails, rappel: b.rappel, confirmationAuto: ouNul(b.confirmationAuto), avanceMaxJours: Number(b.avanceMax), delaiMinutes: Number(b.delai) } } }),
  telephone: (b) => ({ reglages: { telephoneRestaurant: b.tel.trim() } }),
};
export function corpsCadre<C extends CadreReglages>(cadre: C, b: Brouillons[C], ctx: ContexteReglages): CorpsCadre {
  return CORPS[cadre](b, ctx);
}

/** Les clés de `?reglage=` que la page connaît : ses cadres qui s'enregistrent, les plans de salle et le fichier clients */
export const ANCRES_REGLAGES = ["horaires", "creneaux", "places", "zones", "prise", "exceptions", "en-ligne", "telephone", "plans", "clients"] as const;
export type AncreReglages = (typeof ANCRES_REGLAGES)[number];
export const estAncreReglages = (v: unknown): v is AncreReglages => ANCRES_REGLAGES.includes(v as AncreReglages);
/** L'adresse de la page des réglages du cahier, sur un cadre si on le nomme */
export const lienReglagesCahier = (ancre?: AncreReglages) => (ancre ? `/reservations/reglages?reglage=${ancre}` : "/reservations/reglages");
