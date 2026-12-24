import { BON, MAUVAIS, MUTED, OCRE_FONCE } from "@/components/ui/charte";

/**
 * Le catalogue des étiquettes du fichier clients (26/12/2026) : des catégories ordonnées, chacune avec sa couleur, ses
 * étiquettes et, si elle est « réservée », visible et modifiable par les managers et la direction seulement.
 * Rangé avec les réglages de l'établissement (`etablissement_params`, clé « reservations_etiquettes ») : aucune colonne
 * nouvelle. Les fiches gardent leurs étiquettes en texte (colonne `etiquettes`) ; le rattachement d'une étiquette à sa
 * catégorie se fait par le nom, sans regarder la casse ni les accents.
 * Du calcul seulement, ni écran ni base (testé dans __tests__/reservationsEtiquettes.test.ts).
 *
 * Ce qu'un équipier voit et change (les routes l'appliquent, voir etiquettesVisibles et etiquettesEquipier) :
 *   seulement les étiquettes d'une catégorie ouverte du catalogue. Une étiquette d'une catégorie réservée, et une
 *   étiquette hors catalogue (« Autres » : on ne sait pas ce qu'elle dit), ne lui sont jamais renvoyées ; quand il
 *   enregistre une fiche, elles restent sur la fiche.
 *
 * Deux familles, jamais mélangées : `categories`, pour les fiches clients, et `reservations` (27/12/2026), pour les
 * réservations elles-mêmes (type d'événement…). Mêmes règles pour les deux ; tout ce qui travaille sur une seule
 * famille reçoit un catalogue simple, rendu par familleClients ou familleReservations.
 */
export const CLE_ETIQUETTES = "reservations_etiquettes";
export const BORNES_CATALOGUE = { categories: 12, etiquettes: 120, nom: 40 };

/** La palette fermée : huit teintes sobres, lisibles en texte sur fond blanc et en pastille teintée. Pas de couleur libre. */
export const TEINTES = ["rouge", "ocre", "vert", "sarcelle", "bleu", "violet", "prune", "gris"] as const;
export type TeinteEtiquette = (typeof TEINTES)[number];
export const COULEUR_TEINTE: Record<TeinteEtiquette, string> = {
  rouge: MAUVAIS, ocre: OCRE_FONCE, vert: BON, sarcelle: "#2f7474", bleu: "#2f5d8a", violet: "#5f4b8b", prune: "#8a4a5a", gris: MUTED,
};
export const LIBELLE_TEINTE: Record<TeinteEtiquette, string> = {
  rouge: "Rouge", ocre: "Ocre", vert: "Vert", sarcelle: "Sarcelle", bleu: "Bleu", violet: "Violet", prune: "Prune", gris: "Gris",
};
const estTeinte = (v: unknown): v is TeinteEtiquette => TEINTES.includes(v as TeinteEtiquette);

export type CategorieEtiquettes = {
  id: string;
  nom: string;
  couleur: TeinteEtiquette;
  /** Vrai : visible et modifiable par les managers et la direction seulement */
  reservee: boolean;
  /** Les étiquettes, dans l'ordre où elles se montrent */
  etiquettes: string[];
};
export type CatalogueEtiquettes = {
  /** Pour les fiches clients */
  categories: CategorieEtiquettes[];
  /** Pour les réservations ; absente d'un catalogue enregistré avant cette famille : celle de départ s'applique (familleReservations) */
  reservations?: CategorieEtiquettes[];
};
export type FamilleEtiquettes = "clients" | "reservations";

/** Deux noms sont le même sans regarder la casse, les accents ni les lettres liées (« Œufs » = « oeufs ») ; même règle que les étiquettes d'une fiche */
export const cleEtiquette = (e: string): string => e.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae");
const uneLigne = (s: string): string => s.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();

/** La catégorie des étiquettes qui ne sont pas (ou plus) dans le catalogue : elle n'est pas enregistrée, et se range en dernier */
export const ID_AUTRES = "autres";
export const CATEGORIE_AUTRES: Omit<CategorieEtiquettes, "etiquettes"> = { id: ID_AUTRES, nom: "Autres", couleur: "gris", reservee: true };

/**
 * Le catalogue de départ, proposé tant que rien n'est enregistré : les catégories et les étiquettes relevées dans
 * l'ancien outil du restaurant. Seule « Avertissement » est réservée : les allergies et les restrictions alimentaires se
 * voient et se posent par toute l'équipe, en salle comme en cuisine (demande de Paul du 24/12/2026).
 * Les quatorze allergènes sont ceux de la réglementation.
 */
export const CATALOGUE_DEPART: CatalogueEtiquettes = {
  categories: [
    { id: "avertissement", nom: "Avertissement", couleur: "rouge", reservee: true, etiquettes: ["Liste noire", "No-show"] },
    {
      id: "allergies", nom: "Allergies et restrictions alimentaires", couleur: "ocre", reservee: false,
      etiquettes: [
        "Gluten", "Crustacés", "Œufs", "Poisson", "Arachides", "Soja", "Lait", "Fruits à coque", "Céleri", "Moutarde", "Sésame", "Sulfites", "Lupin", "Mollusques",
        "Végétarien", "Vegan", "Sans porc", "Sans alcool", "Grossesse", "Diabétique",
      ],
    },
    { id: "vip", nom: "VIP ou relation", couleur: "violet", reservee: false, etiquettes: ["Amis & Famille", "VIP 1", "VIP 2", "VIP 3", "VIP 4", "VIP 5"] },
    {
      id: "clients", nom: "Clients", couleur: "bleu", reservee: false,
      etiquettes: ["Malouin", "Commerçant", "Restaurateur", "Long à table", "Rapide", "Bonne table", "Beaumanoir", "Infirmier", "Pompier", "Policier", "Ne pas renouveler"],
    },
    { id: "etat", nom: "État", couleur: "sarcelle", reservee: false, etiquettes: ["Adorable", "Très gentils", "Impolis", "Enfant bruyant", "Pas agréable", "Mauvais commentaire", "Ne pas accepter", "No dog"] },
  ],
};

/** La famille « pour les réservations » de départ, tant que rien d'autre n'est enregistré */
export const DEPART_RESERVATIONS: CategorieEtiquettes[] = [
  { id: "evenement", nom: "Type d'événement", couleur: "prune", reservee: false, etiquettes: ["Anniversaire", "Mariage", "Séminaire", "Repas de famille", "Repas d'affaires", "Enterrement", "Baptême"] },
];
/** Une seule famille, sous la forme d'un catalogue simple : c'est elle qu'on donne au sélecteur, aux pilules et aux filtres par rôle */
export const familleClients = (c: CatalogueEtiquettes): CatalogueEtiquettes => ({ categories: c.categories });
export const familleReservations = (c: CatalogueEtiquettes): CatalogueEtiquettes => ({ categories: c.reservations ?? DEPART_RESERVATIONS });
/** Le catalogue entier avec une famille remplacée, l'autre laissée telle quelle */
export const avecFamille = (c: CatalogueEtiquettes, famille: FamilleEtiquettes, categories: CategorieEtiquettes[]): CatalogueEtiquettes =>
  (famille === "clients" ? { ...c, categories } : { ...c, reservations: categories });

const ID = /^[\w-]{1,40}$/;

/**
 * Remet d'aplomb un catalogue lu en base : ce qui est illisible est écarté, une étiquette en double (sans casse ni
 * accents, sur toute sa famille) n'est gardée qu'à sa première place. Rien d'enregistré (null) : le catalogue de départ.
 * La famille des réservations n'est rendue que si elle est enregistrée. Un identifiant ne sert qu'une fois, familles comprises.
 */
export function lireCatalogue(brut: unknown): CatalogueEtiquettes {
  if (brut == null) return CATALOGUE_DEPART;
  const objet = (typeof brut === "object" ? brut : {}) as { categories?: unknown; reservations?: unknown }, ids = new Set<string>();
  const categories = lireFamille(Array.isArray(objet.categories) ? objet.categories : [], ids);
  return Array.isArray(objet.reservations) ? { categories, reservations: lireFamille(objet.reservations, ids) } : { categories };
}
function lireFamille(liste: unknown[], ids: Set<string>): CategorieEtiquettes[] {
  const noms = new Set<string>(), vues = new Set<string>(), categories: CategorieEtiquettes[] = [];
  for (const [i, b] of liste.entries()) {
    if (!b || typeof b !== "object" || categories.length >= BORNES_CATALOGUE.categories) continue;
    const c = b as Record<string, unknown>;
    const nom = typeof c.nom === "string" ? uneLigne(c.nom).slice(0, BORNES_CATALOGUE.nom) : "";
    if (!nom || noms.has(cleEtiquette(nom)) || cleEtiquette(nom) === cleEtiquette(CATEGORIE_AUTRES.nom)) continue;
    let id = typeof c.id === "string" && ID.test(c.id) && c.id !== ID_AUTRES ? c.id : `c${i + 1}`;
    while (ids.has(id)) id = `${id}-b`;
    ids.add(id); noms.add(cleEtiquette(nom));
    const etiquettes: string[] = [];
    for (const e of Array.isArray(c.etiquettes) ? c.etiquettes : []) {
      const propre = typeof e === "string" ? uneLigne(e) : "";
      if (!propre || propre.length > BORNES_CATALOGUE.nom || vues.has(cleEtiquette(propre)) || etiquettes.length >= BORNES_CATALOGUE.etiquettes) continue;
      vues.add(cleEtiquette(propre));
      etiquettes.push(propre);
    }
    // Une catégorie dont on ne sait pas lire si elle est réservée l'est : dans le doute, on montre moins
    categories.push({ id, nom, couleur: estTeinte(c.couleur) ? c.couleur : "gris", reservee: c.reservee !== false, etiquettes });
  }
  return categories;
}

/**
 * Contrôle du catalogue reçu de l'écran avant de l'enregistrer : rien n'est corrigé ni coupé en silence, ce qui ne tient
 * pas debout est dit en une phrase. Noms de catégorie uniques, noms d'étiquette uniques, dans chaque famille (sans
 * casse ni accents), 12 catégories et 120 étiquettes par catégorie au plus, 40 caractères, couleur prise dans la palette.
 */
export function validerCatalogue(brut: unknown): { catalogue: CatalogueEtiquettes } | { erreur: string } {
  const objet = (brut && typeof brut === "object" ? brut : {}) as { categories?: unknown; reservations?: unknown }, ids = new Set<string>();
  const clients = validerFamille(objet.categories, ids);
  if ("erreur" in clients || objet.reservations === undefined) return "erreur" in clients ? clients : { catalogue: { categories: clients.categories } };
  const resas = validerFamille(objet.reservations, ids);
  return "erreur" in resas ? resas : { catalogue: { categories: clients.categories, reservations: resas.categories } };
}
function validerFamille(liste: unknown, ids: Set<string>): { categories: CategorieEtiquettes[] } | { erreur: string } {
  if (!Array.isArray(liste)) return { erreur: "Le catalogue des étiquettes est illisible." };
  if (liste.length > BORNES_CATALOGUE.categories) return { erreur: `Pas plus de ${BORNES_CATALOGUE.categories} catégories d'étiquettes.` };
  const noms = new Set<string>(), vues = new Map<string, string>(), categories: CategorieEtiquettes[] = [];
  for (const b of liste) {
    if (!b || typeof b !== "object" || Array.isArray(b)) return { erreur: "Une catégorie d'étiquettes est illisible." };
    const c = b as Record<string, unknown>;
    const nom = typeof c.nom === "string" ? uneLigne(c.nom) : "";
    if (!nom) return { erreur: "Une catégorie n'a pas de nom." };
    if (nom.length > BORNES_CATALOGUE.nom) return { erreur: `Le nom de la catégorie « ${nom.slice(0, 20)}… » dépasse ${BORNES_CATALOGUE.nom} caractères.` };
    if (cleEtiquette(nom) === cleEtiquette(CATEGORIE_AUTRES.nom)) return { erreur: "« Autres » est le nom de la catégorie des étiquettes hors catalogue : choisissez un autre nom." };
    if (noms.has(cleEtiquette(nom))) return { erreur: `Deux catégories s'appellent « ${nom} ».` };
    if (typeof c.id !== "string" || !ID.test(c.id) || c.id === ID_AUTRES || ids.has(c.id)) return { erreur: `La catégorie « ${nom} » n'a pas pu être lue. Rechargez la page.` };
    if (!estTeinte(c.couleur)) return { erreur: `Choisissez la couleur de la catégorie « ${nom} » dans la palette.` };
    if (typeof c.reservee !== "boolean") return { erreur: `Dites si la catégorie « ${nom} » est réservée aux managers et à la direction.` };
    if (!Array.isArray(c.etiquettes) || c.etiquettes.some((e) => typeof e !== "string")) return { erreur: `Les étiquettes de la catégorie « ${nom} » sont illisibles.` };
    if (c.etiquettes.length > BORNES_CATALOGUE.etiquettes) return { erreur: `La catégorie « ${nom} » porte plus de ${BORNES_CATALOGUE.etiquettes} étiquettes.` };
    ids.add(c.id); noms.add(cleEtiquette(nom));
    const etiquettes: string[] = [];
    for (const e of c.etiquettes as string[]) {
      const propre = uneLigne(e);
      if (!propre) return { erreur: `Une étiquette de la catégorie « ${nom} » est vide.` };
      if (propre.length > BORNES_CATALOGUE.nom) return { erreur: `L'étiquette « ${propre.slice(0, 20)}… » dépasse ${BORNES_CATALOGUE.nom} caractères.` };
      const deja = vues.get(cleEtiquette(propre));
      if (deja !== undefined) return { erreur: deja === nom ? `L'étiquette « ${propre} » est deux fois dans la catégorie « ${nom} ».` : `L'étiquette « ${propre} » est déjà dans la catégorie « ${deja} ».` };
      vues.set(cleEtiquette(propre), nom);
      etiquettes.push(propre);
    }
    categories.push({ id: c.id, nom, couleur: c.couleur, reservee: c.reservee, etiquettes });
  }
  return { categories };
}

/** La catégorie du catalogue qui porte cette étiquette (par le nom, sans casse ni accents) ; null si elle est hors catalogue */
export function categorieDe(catalogue: CatalogueEtiquettes, nom: string): CategorieEtiquettes | null {
  const cle = cleEtiquette(nom);
  if (!cle) return null;
  return catalogue.categories.find((c) => c.etiquettes.some((e) => cleEtiquette(e) === cle)) ?? null;
}
/** La teinte d'une étiquette : celle de sa catégorie, gris pour une étiquette hors catalogue */
export const teinteEtiquette = (catalogue: CatalogueEtiquettes, nom: string): TeinteEtiquette => categorieDe(catalogue, nom)?.couleur ?? CATEGORIE_AUTRES.couleur;
/** La couleur d'une étiquette, prête pour l'écran (pastille teintée, texte à la couleur) */
export const couleurEtiquette = (catalogue: CatalogueEtiquettes, nom: string): string => COULEUR_TEINTE[teinteEtiquette(catalogue, nom)];

/** Les catégories à voir d'un coup d'œil quand on reconnaît un client : VIP d'abord, puis allergies (identifiants du catalogue de départ, gardés quand la catégorie est renommée) */
export const ID_VIP = "vip", ID_ALLERGIES = "allergies";
/** Ces deux catégories servent aux propositions de clients, par leur identifiant : elles se renomment mais ne se suppriment pas */
export const categorieFixe = (id: string): boolean => id === ID_VIP || id === ID_ALLERGIES;
/** La catégorie fixe que ce changement de catalogue supprimerait ; null s'il n'en retire aucune */
export const categorieFixePerdue = (avant: CatalogueEtiquettes, apres: CatalogueEtiquettes): CategorieEtiquettes | null =>
  avant.categories.find((c) => categorieFixe(c.id) && !apres.categories.some((x) => x.id === c.id)) ?? null;
export type EtiquetteTeintee = { nom: string; couleur: TeinteEtiquette };
/** Parmi ces étiquettes, celles des catégories demandées, dans l'ordre demandé, avec leur teinte */
export const etiquettesDe = (catalogue: CatalogueEtiquettes, noms: readonly string[], ids: readonly string[]): EtiquetteTeintee[] =>
  ids.flatMap((id) => noms.flatMap((nom) => { const c = categorieDe(catalogue, nom); return c?.id === id ? [{ nom, couleur: c.couleur }] : []; }));

export type EtiquettesRangees = { categorie: Omit<CategorieEtiquettes, "etiquettes">; couleur: string; etiquettes: string[] };
/**
 * Les étiquettes d'une fiche rangées par catégorie, dans l'ordre du catalogue, chacune dans l'ordre de sa catégorie ;
 * celles qui sont hors catalogue viennent en dernier, dans « Autres ». Les catégories sans étiquette ne sont pas rendues.
 */
export function rangerEtiquettes(catalogue: CatalogueEtiquettes, noms: readonly string[]): EtiquettesRangees[] {
  const reste = new Map<string, string>();
  for (const n of noms) if (typeof n === "string" && cleEtiquette(n) && !reste.has(cleEtiquette(n))) reste.set(cleEtiquette(n), n);
  const sortie: EtiquettesRangees[] = [];
  for (const { etiquettes, ...categorie } of catalogue.categories) {
    const siennes: string[] = [];
    for (const e of etiquettes) { const porte = reste.get(cleEtiquette(e)); if (porte !== undefined) { siennes.push(porte); reste.delete(cleEtiquette(e)); } }
    if (siennes.length > 0) sortie.push({ categorie, couleur: COULEUR_TEINTE[categorie.couleur], etiquettes: siennes });
  }
  if (reste.size > 0) sortie.push({ categorie: CATEGORIE_AUTRES, couleur: COULEUR_TEINTE[CATEGORIE_AUTRES.couleur], etiquettes: [...reste.values()] });
  return sortie;
}

/** Le catalogue tel qu'une personne le reçoit : entier pour un manager ou la direction, sans les catégories réservées pour un équipier */
export function catalogueVisible(catalogue: CatalogueEtiquettes, manager: boolean): CatalogueEtiquettes {
  if (manager) return catalogue;
  const ouvertes = (l: CategorieEtiquettes[]) => l.filter((c) => !c.reservee);
  return { categories: ouvertes(catalogue.categories), ...(catalogue.reservations ? { reservations: ouvertes(catalogue.reservations) } : {}) };
}
/** Cette personne a-t-elle le droit de voir cette étiquette ? Un équipier : seulement celles d'une catégorie ouverte du catalogue */
export function etiquetteVisible(catalogue: CatalogueEtiquettes, nom: string, manager: boolean): boolean {
  if (manager) return true;
  const c = categorieDe(catalogue, nom);
  return !!c && !c.reservee;
}
/** Les étiquettes d'une fiche que cette personne reçoit, dans l'ordre de la fiche */
export function etiquettesVisibles(catalogue: CatalogueEtiquettes, noms: readonly unknown[] | null | undefined, manager: boolean): string[] {
  return (noms ?? []).filter((n): n is string => typeof n === "string" && etiquetteVisible(catalogue, n, manager));
}
/** La fiche porte-t-elle des étiquettes que cette personne ne reçoit pas ? Seulement oui ou non : ni nom, ni catégorie, ni nombre */
export function etiquettesMasquees(catalogue: CatalogueEtiquettes, noms: readonly unknown[] | null | undefined, manager: boolean): boolean {
  return (noms ?? []).some((n) => typeof n === "string" && !!n.trim() && !etiquetteVisible(catalogue, n, manager));
}
/**
 * La liste reçue à l'ouverture de la fiche (`depart`) n'est plus celle que cette personne verrait maintenant : un autre
 * poste a changé la fiche, ou le catalogue a changé ce qui est visible. L'ordre ne compte pas. L'enregistrement remplace
 * toute la liste : il est alors refusé plutôt que d'effacer ce qui a été posé entre-temps.
 */
export function etiquettesOntChange(depart: readonly string[], maintenant: readonly string[]): boolean {
  const trie = (l: readonly string[]) => JSON.stringify([...l].sort());
  return trie(depart) !== trie(maintenant);
}
export const ERREUR_ETIQUETTES_CHANGEES = "Les étiquettes ont changé sur un autre poste : fermez la fiche et rouvrez-la.";

export const ERREUR_ETIQUETTE_RESERVEE = "Cette étiquette n'est pas dans les catégories ouvertes à l'équipe : seul un manager ou la direction la pose.";
/**
 * Les étiquettes à écrire quand un équipier enregistre une fiche : ce qu'il a choisi (seulement des étiquettes d'une
 * catégorie ouverte du catalogue, sinon refus), plus tout ce que la fiche porte et qu'il ne voit pas (catégories
 * réservées, hors catalogue), gardé tel quel à sa place. Il ne peut donc ni lire, ni poser, ni effacer une étiquette réservée.
 * `max` : le nombre d'étiquettes qu'une fiche porte au plus.
 */
export function etiquettesEquipier(catalogue: CatalogueEtiquettes, enBase: readonly unknown[] | null | undefined, choisies: readonly string[], max: number): { etiquettes: string[] } | { erreur: string; interdit?: true } {
  if (choisies.some((e) => !etiquetteVisible(catalogue, e, false))) return { erreur: ERREUR_ETIQUETTE_RESERVEE, interdit: true };
  const voulues = new Map<string, string>();
  for (const e of choisies) if (cleEtiquette(e) && !voulues.has(cleEtiquette(e))) voulues.set(cleEtiquette(e), e);
  // L'ordre de la fiche est gardé : ce qu'il ne voit pas reste à sa place, ce qu'il a retiré s'en va, ce qu'il ajoute vient à la fin
  const etiquettes: string[] = [], posees = new Set<string>();
  for (const e of enBase ?? []) {
    if (typeof e !== "string" || !e.trim() || posees.has(cleEtiquette(e))) continue;
    if (!etiquetteVisible(catalogue, e, false) || voulues.has(cleEtiquette(e))) { etiquettes.push(e); posees.add(cleEtiquette(e)); }
  }
  for (const [cle, e] of voulues) if (!posees.has(cle)) etiquettes.push(e);
  if (etiquettes.length > max) return { erreur: "Cette fiche porte déjà trop d'étiquettes pour en ajouter : demandez à un manager d'en retirer." };
  return { etiquettes };
}

/* ── La saisie d'une catégorie dans les réglages ───────── */

export type EtiquetteSaisie = { nom: string; /** Le nom enregistré ; null pour une étiquette ajoutée dans la saisie */ origine: string | null };
export type BrouillonCategorie = {
  nom: string; couleur: TeinteEtiquette; reservee: boolean; etiquettes: EtiquetteSaisie[];
  /** La catégorie enregistrée au début de la saisie : si elle a changé depuis, le brouillon n'est plus envoyé */
  base: CategorieEtiquettes;
};
/** L'étiquette en cours de renommage : `nom` est celui qu'elle avait quand on l'a touchée */
export type EditionEtiquette = { rang: number; nom: string; texte: string };

export const brouillonDe = (c: CategorieEtiquettes): BrouillonCategorie => ({ nom: c.nom, couleur: c.couleur, reservee: c.reservee, etiquettes: c.etiquettes.map((nom) => ({ nom, origine: nom })), base: c });
export const categorieDuBrouillon = (id: string, b: BrouillonCategorie): CategorieEtiquettes => ({ id, nom: uneLigne(b.nom), couleur: b.couleur, reservee: b.reservee, etiquettes: b.etiquettes.map((e) => uneLigne(e.nom)) });
export const memeCategorie = (a: CategorieEtiquettes, b: CategorieEtiquettes): boolean =>
  a.id === b.id && a.nom === b.nom && a.couleur === b.couleur && a.reservee === b.reservee && a.etiquettes.length === b.etiquettes.length && a.etiquettes.every((e, i) => e === b.etiquettes[i]);
/** Le brouillon dit-il la même chose que la catégorie enregistrée ? Au caractère près, pour ne pas effacer une espace en cours de frappe */
export const brouillonInchange = (c: CategorieEtiquettes, b: BrouillonCategorie): boolean =>
  memeCategorie(c, { id: c.id, nom: b.nom, couleur: b.couleur, reservee: b.reservee, etiquettes: b.etiquettes.map((e) => e.nom) });

/**
 * Le brouillon avec ce qui est tapé mais pas encore validé : le nouveau nom d'une étiquette (sans « Renommer ») et une
 * nouvelle étiquette (sans « Ajouter »). « Enregistrer » ne perd donc aucun texte en silence.
 */
export function integrerSaisie(b: BrouillonCategorie, edition: EditionEtiquette | null, ajout: string): { brouillon: BrouillonCategorie } | { erreur: string } {
  let etiquettes = b.etiquettes;
  const renomme = edition ? uneLigne(edition.texte) : "";
  if (edition && renomme && renomme !== edition.nom && etiquettes[edition.rang]?.nom === edition.nom) {
    if (etiquettes.some((e, i) => i !== edition.rang && cleEtiquette(e.nom) === cleEtiquette(renomme))) return { erreur: `L'étiquette « ${renomme} » est déjà dans cette catégorie.` };
    etiquettes = etiquettes.map((e, i) => (i === edition.rang ? { ...e, nom: renomme } : e));
  }
  const nouveau = uneLigne(ajout);
  if (nouveau) {
    if (etiquettes.some((e) => cleEtiquette(e.nom) === cleEtiquette(nouveau))) return { erreur: `L'étiquette « ${nouveau} » est déjà dans cette catégorie.` };
    etiquettes = [...etiquettes, { nom: nouveau, origine: null }];
  }
  return { brouillon: etiquettes === b.etiquettes ? b : { ...b, etiquettes } };
}

/** Ce qui a été changé pendant l'envoi de `envoye`, reposé sur la catégorie qui vient d'être enregistrée */
export function reposerBrouillon(b: BrouillonCategorie, envoye: BrouillonCategorie, enregistree: CategorieEtiquettes): BrouillonCategorie {
  return {
    ...b, base: enregistree,
    etiquettes: b.etiquettes.map((e) => {
      const partie = envoye.etiquettes.find((x) => (e.origine != null ? x.origine === e.origine : x.origine == null && x.nom === e.nom));
      return partie ? { ...e, origine: uneLigne(partie.nom) } : e;
    }),
  };
}

/**
 * Un nom qui vient d'être quitté est-il repris trop tôt ? (« VIP 5 » devient « VIP Or » et « VIP 4 » devient « VIP 5 ».)
 * Les fiches portent encore l'ancien nom : les deux groupes de clients s'y mélangeraient, sans retour possible. Rend la
 * phrase à montrer, ou null. `suites` : les renommages proposés sur les fiches ; ceux qu'on a choisi de laisser, ou
 * allés au bout, ne bloquent plus rien. Une étiquette peut toujours revenir à son propre ancien nom.
 */
export function nomReprisTropTot(etiquettes: readonly EtiquetteSaisie[], suites: readonly { ancien: string; nouveau: string; etat: string; sautees?: number }[]): string | null {
  const quittes = new Set<string>();
  for (const e of etiquettes) if (e.origine != null && cleEtiquette(e.nom) !== cleEtiquette(e.origine)) quittes.add(cleEtiquette(e.origine));
  const enSuspens = suites.filter((s) => s.etat !== "laisse" && (s.etat !== "fait" || (s.sautees ?? 0) > 0) && cleEtiquette(s.ancien) !== cleEtiquette(s.nouveau));
  for (const e of etiquettes) {
    const cle = cleEtiquette(e.nom);
    if (!cle || (e.origine != null && cleEtiquette(e.origine) === cle)) continue;
    if (quittes.has(cle)) return `« ${uneLigne(e.nom)} » est l'ancien nom d'une étiquette que vous venez de renommer : enregistrez d'abord ce renommage et suivez-le sur les fiches, puis réutilisez ce nom.`;
    if (enSuspens.some((s) => cleEtiquette(s.ancien) === cle && !(e.origine != null && cleEtiquette(e.origine) === cleEtiquette(s.nouveau))))
      return `« ${uneLigne(e.nom)} » vient d'être renommée et des fiches peuvent encore porter ce nom : terminez d'abord le renommage sur les fiches, proposé dans son cadre, puis réutilisez ce nom.`;
  }
  return null;
}

/* ── Renommer une étiquette sur les fiches ─────────────── */

/**
 * Le renommage demandé tient-il debout face au catalogue enregistré ? Le nouveau nom doit être une étiquette du
 * catalogue, écrite à l'identique ; l'ancien ne doit plus y être (sauf si seule l'écriture change : « vip » → « VIP »).
 * Sans cela, la route servirait à verser une étiquette du catalogue dans une autre.
 */
export function validerRenommage(catalogue: CatalogueEtiquettes, ancienBrut: unknown, nouveauBrut: unknown): { ancien: string; nouveau: string } | { erreur: string } {
  if (typeof ancienBrut !== "string" || typeof nouveauBrut !== "string") return { erreur: "Renommage illisible." };
  const ancien = uneLigne(ancienBrut), nouveau = uneLigne(nouveauBrut);
  if (!ancien || !nouveau || ancien.length > BORNES_CATALOGUE.nom || nouveau.length > BORNES_CATALOGUE.nom) return { erreur: "Renommage illisible." };
  if (ancien === nouveau) return { erreur: "L'étiquette porte déjà ce nom." };
  if (!catalogue.categories.some((c) => c.etiquettes.includes(nouveau))) return { erreur: `« ${nouveau} » n'est pas dans le catalogue enregistré : enregistrez d'abord la catégorie.` };
  if (cleEtiquette(ancien) !== cleEtiquette(nouveau) && categorieDe(catalogue, ancien)) return { erreur: `« ${ancien} » est encore une étiquette du catalogue : elle ne peut pas être versée dans une autre.` };
  return { ancien, nouveau };
}
/**
 * Les étiquettes d'une fiche après renommage ; null si la fiche ne change pas. L'ancienne (sans casse ni accents)
 * prend le nouveau nom à sa place ; si la fiche porte déjà le nouveau, il n'y reste qu'une fois.
 */
export function renommerSurFiche(etiquettes: readonly unknown[] | null | undefined, ancien: string, nouveau: string): string[] | null {
  const liste = (etiquettes ?? []).filter((e): e is string => typeof e === "string");
  const cleAncien = cleEtiquette(ancien), cleNouveau = cleEtiquette(nouveau);
  if (!liste.some((e) => cleEtiquette(e) === cleAncien && e !== nouveau)) return null;
  const sortie: string[] = [];
  let pose = false;
  for (const e of liste) {
    const cle = cleEtiquette(e);
    if (cle === cleAncien || cle === cleNouveau) { if (!pose) { sortie.push(nouveau); pose = true; } }
    else sortie.push(e);
  }
  return sortie;
}

/**
 * Les propositions « renommer aussi sur les fiches » encore à l'écran, après un nouvel enregistrement. Une proposition
 * sans réponse n'est pas perdue parce qu'on enregistre autre chose ; si l'étiquette a encore changé de nom entre-temps
 * (A → B, puis B → C), l'ancienne vise le dernier nom : B n'est plus au catalogue, la route la refuserait.
 */
export function suivreRenommages<T extends { ancien: string; nouveau: string; etat: string }>(enCours: readonly T[], nouvelles: readonly T[]): T[] {
  const suivies = enCours.map((s) => {
    const suite = s.etat === "question" || s.etat === "erreur" ? nouvelles.find((n) => n.ancien === s.nouveau) : undefined;
    return suite ? { ...s, nouveau: suite.nouveau } : s;
  });
  // Revenue à son premier nom : il n'y a plus rien à renommer. Rangs gardés (un renommage en cours est désigné par le sien)
  return [...suivies.map((s) => (s.ancien === s.nouveau ? { ...s, etat: "laisse" } : s)), ...nouvelles];
}

/** Fiches renommées au plus par appel de la route : l'écran rappelle tant qu'il en reste */
export const LOT_RENOMMAGE = 200;
