/**
 * Paramètres (23/12/2026) : le catalogue de TOUS les réglages de l'application, rangés par module comme dans le menu.
 * La page /settings l'affiche : un cadre par module, une ligne par réglage, un clic pour y aller.
 *
 * Les écrans de réglage restent dans leur page. Quand un réglage s'ouvre à l'intérieur d'une page (volet, fenêtre,
 * onglet, bloc plus bas), l'adresse porte `?reglage=<cle>` et la page l'ouvre toute seule (src/hooks/useReglageDemande.ts).
 * Les réglages de la fiche d'un établissement passent par la liste : `/settings/etablissements?reglage=<cle>`,
 * parce que la fiche dépend de l'établissement choisi.
 *
 * Données et fonctions pures : pas de React ici.
 */

export type ReglageCatalogue = {
  /** Le nom du réglage, en mots simples */
  intitule: string;
  /** Une phrase : ce qu'on y règle */
  detail: string;
  /** L'adresse qui y mène en un clic */
  href: string;
  /** Autres mots que l'on taperait pour le trouver */
  motsCles?: string[];
  /** Le réglage se fait établissement par établissement */
  parEtablissement?: boolean;
  /** Rôles qui peuvent utiliser le réglage, quand l'écran est plus strict que sa page */
  roles?: ("group_admin" | "manager" | "equipier")[];
  /** Permissions toutes exigées par l'écran du réglage */
  permissions?: string[];
  /** Le réglage n'existe que sur grand écran, ou que sur téléphone et tablette */
  ecran?: "large" | "etroit";
  /** Le réglage n'existe pas à Piccola Mia (pas de caisse Popina) ni en mode tablette */
  caisse?: boolean;
  /** Réservé à Piccola Mia (l'événementiel) */
  piccola?: boolean;
};

export type ModuleParametres = { id: string; nom: string; detail: string; reglages: ReglageCatalogue[] };

/**
 * Les sections du menu, dans son ordre : Paramètres range ses modules de la même façon, pour qu'on retrouve
 * un réglage là où l'on trouve déjà son écran (24/12/2026).
 */
export const SECTIONS_PARAMETRES = ["Service", "Cuisine", "Achats et stock", "Équipe", "Pilotage", "Configuration"] as const;
export type SectionParametres = (typeof SECTIONS_PARAMETRES)[number];
/** La section de chaque module, et sa place dans la section (l'ordre du menu) */
const RANGEMENT: Record<string, [SectionParametres, number]> = {
  reservations: ["Service", 1], carte: ["Service", 2], cave: ["Service", 3], evenementiel: ["Service", 4],
  "fiches-techniques": ["Cuisine", 1], empatements: ["Cuisine", 2], haccp: ["Cuisine", 3],
  commandes: ["Achats et stock", 1], "base-produits": ["Achats et stock", 2], inventaire: ["Achats et stock", 3], fournisseurs: ["Achats et stock", 4], achats: ["Achats et stock", 5], epicerie: ["Achats et stock", 6],
  equipe: ["Équipe", 1], planning: ["Équipe", 2], conges: ["Équipe", 3], paie: ["Équipe", 4],
  objectifs: ["Pilotage", 1], finance: ["Pilotage", 2],
  etablissements: ["Configuration", 1], notifications: ["Configuration", 2], tablette: ["Configuration", 3], "mon-compte": ["Configuration", 4],
};
export const sectionDe = (m: Pick<ModuleParametres, "id">): SectionParametres => RANGEMENT[m.id]?.[0] ?? "Configuration";
/** Les modules rangés par section du menu, sections vides retirées */
export function parSection(modules: ModuleParametres[]): { section: SectionParametres; modules: ModuleParametres[] }[] {
  return SECTIONS_PARAMETRES
    .map((section) => ({ section, modules: modules.filter((m) => sectionDe(m) === section).sort((a, b) => (RANGEMENT[a.id]?.[1] ?? 99) - (RANGEMENT[b.id]?.[1] ?? 99)) }))
    .filter((g) => g.modules.length > 0);
}
/** Les sous-menus de Paramètres : une page par section du menu, qui montre tous ses réglages en tuiles */
export const CLE_SECTION: Record<SectionParametres, string> = { Service: "service", Cuisine: "cuisine", "Achats et stock": "achats-et-stock", "Équipe": "equipe", Pilotage: "pilotage", Configuration: "configuration" };
export const lienSection = (section: SectionParametres) => `/settings/section/${CLE_SECTION[section]}`;
export const sectionDeCle = (cle: string): SectionParametres | null => SECTIONS_PARAMETRES.find((s) => CLE_SECTION[s] === cle) ?? null;
/** L'adresse de la page des réglages d'un module */
export const lienModule = (id: string) => `/settings/module/${id}`;

/* ── Adresses ──────────────────────────────────────────── */

/** Même forme que lienReglage (src/hooks/useReglageDemande.ts), recopiée ici pour rester sans React */
const ouvrir = (page: string, cle: string) => `${page}${page.includes("?") ? "&" : "?"}reglage=${cle}`;

/** Un réglage de la fiche d'un établissement : on passe par la liste, qui garde la clé jusqu'à la fiche */
const ficheEtablissement = (cle: string) => ouvrir("/settings/etablissements", cle);
/** Un sous-menu de la page des réglages du cahier de réservations (clés de SUJETS_REGLAGES, même forme que lienReglagesCahier, src/lib/reservationsReglages.ts) */
export const reglageCahier = (sujet: string) => ouvrir("/reservations/reglages", sujet);
/** Un bloc de la configuration du planning */
const configPlanning = (cle: string) => ouvrir("/rh/planning/configuration", cle);

/* ── Texte : sans accents ni casse ─────────────────────── */

const sansAccent = (texte: string) => texte.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Pour le classement : on ignore aussi les guillemets et la ponctuation du début */
const cleDeTri = (texte: string) => sansAccent(texte).replace(/[^a-z0-9]+/g, " ").trim();
const comparer = (a: string, b: string) => { const x = cleDeTri(a), y = cleDeTri(b); return x < y ? -1 : x > y ? 1 : 0; };

/* ── Le catalogue ──────────────────────────────────────── */

const CATALOGUE: ModuleParametres[] = [
  {
    id: "achats",
    nom: "Achats et factures",
    detail: "Les factures des fournisseurs et la façon dont leurs lignes sont reconnues.",
    reglages: [
      {
        intitule: "Factures récupérées de Pennylane",
        detail: "Voir le journal de la récupération automatique des factures et la relancer sur les dix derniers jours.",
        href: "/invoices",
        motsCles: ["import", "récupération automatique", "journal", "pennylane", "nouvelle facture"],
        parEtablissement: true,
      },
      {
        intitule: "Références de facture en attente ou ignorées",
        detail: "Rattacher une référence de facture à un produit, l'ignorer ou la réactiver.",
        href: "/achats/en-attente",
        motsCles: ["rattacher", "ignorer", "lignes en attente", "référence fournisseur", "code"],
        parEtablissement: true,
      },
    ],
  },
  {
    id: "base-produits",
    nom: "Base produits",
    detail: "Les fiches des produits achetés : stock, rangement, codes et ménage de la base.",
    reglages: [
      {
        intitule: "Codes d'un produit chez son fournisseur",
        detail: "Ajouter ou retirer les autres codes d'un produit, pour que factures et bons de livraison le reconnaissent.",
        href: "/ingredients",
        motsCles: ["code fournisseur", "calibre", "origine", "référence", "bon de livraison"],
      },
      {
        intitule: "Doublons de produits",
        detail: "Fusionner deux fiches qui désignent le même produit, ou dire que ce n'est pas un doublon.",
        href: "/ingredients/doublons",
        motsCles: ["fusionner", "doublon", "nettoyer"],
      },
      {
        intitule: "Import et export Excel",
        detail: "Sortir toute la base produits dans un fichier Excel, ou la modifier en masse en le réimportant.",
        href: ouvrir("/ingredients", "excel"),
        motsCles: ["excel", "tableur", "importer", "exporter", "en masse"],
        parEtablissement: true,
      },
      {
        intitule: "Produits actifs ou inactifs",
        detail: "Sortir un produit des listes, des commandes et du prochain inventaire, ou l'y remettre.",
        href: "/ingredients",
        motsCles: ["désactiver", "archiver", "masquer", "interrupteur"],
      },
      {
        intitule: "Stock, rangement et usage d'un produit",
        detail: "Pour chaque produit : stock minimum et stock visé, zone de stockage, unité de commande, usage cuisine ou épicerie, rayon, repas du personnel, établissements.",
        href: "/ingredients",
        motsCles: ["stock minimum", "stock objectif", "zone", "unité de commande", "rayon", "épicerie", "personnel", "seuil"],
      },
    ],
  },
  {
    id: "carte",
    nom: "Carte",
    detail: "Le lien entre la Carte et la caisse.",
    reglages: [
      {
        intitule: "Synchronisation avec la caisse Popina",
        detail: "Relire les touches de la caisse pour mettre la Carte à jour.",
        href: "/carte?vue=articles",
        roles: ["group_admin"], permissions: ["performances.show_money"], caisse: true,
        motsCles: ["popina", "caisse", "synchroniser", "catalogue", "articles"],
      },
      {
        intitule: "Touches de caisse : fiche reliée et dose vendue",
        detail: "Relier chaque touche de la caisse à une fiche technique ou à un produit, et fixer la dose vendue.",
        href: "/carte?vue=articles",
        permissions: ["performances.show_money", "operations.edit_recettes"], caisse: true,
        motsCles: ["popina", "relier", "lien", "dose", "bouteille", "touche", "articles"],
      },
    ],
  },
  {
    id: "fiches-techniques",
    nom: "Fiches techniques",
    detail: "Les catégories des fiches et le calcul de leurs coûts.",
    reglages: [
      {
        intitule: "Catégories des fiches techniques",
        detail: "Nom, couleur, famille, sous-catégories et ordre des catégories de recettes, par établissement.",
        href: "/settings/categories",
        motsCles: ["catégorie", "sous-catégorie", "famille", "couleur", "ordre", "recettes"],
      },
      {
        intitule: "Coûts des fiches : tout recalculer",
        detail: "Remettre le coût de toutes les fiches aux prix d'achat du jour, après avoir vu ce qui change.",
        href: ouvrir("/fiches-techniques", "recalcul"),
        permissions: ["performances.show_money", "operations.edit_recettes"],
        motsCles: ["recalculer", "coût", "prix d'achat", "food cost"],
        parEtablissement: true,
      },
    ],
  },
  {
    id: "cave",
    nom: "Cave",
    detail: "Les vins : prix et accords.",
    reglages: [
      {
        intitule: "Prix d'un vin fixé à la main et accords",
        detail: "Pour chaque vin : un prix hors grille (verre, pichet, bouteille) et ses accords mets et vins.",
        href: "/cave",
        motsCles: ["vin", "tarif", "prix fixe", "hors grille", "verre", "pichet", "accords"],
      },
    ],
  },
  {
    id: "commandes",
    nom: "Commandes",
    detail: "Ce qui prépare les commandes aux fournisseurs.",
    reglages: [
      {
        intitule: "Courses du personnel",
        detail: "Trier les produits Metro entre repas du personnel et restaurant.",
        href: "/commandes/personnel",
        motsCles: ["repas du personnel", "metro", "avantage en nature", "à trier"],
        parEtablissement: true,
      },
      {
        intitule: "Produits épinglés et favoris",
        detail: "Garder un produit toujours visible dans la commande d'un fournisseur, ou le remonter en tête du catalogue.",
        href: "/commandes",
        roles: ["group_admin", "manager"],
        motsCles: ["épingler", "punaise", "favori", "commande simplifiée", "habituels"],
        parEtablissement: true,
      },
      {
        intitule: "Unité de commande d'un produit",
        detail: "Choisir si un produit se commande au carton, au pack, à la pièce ou au kilo.",
        href: "/commandes",
        motsCles: ["carton", "pack", "pièce", "colis", "conditionnement"],
      },
    ],
  },
  {
    id: "conges",
    nom: "Congés",
    detail: "Les règles des congés et des absences de l'équipe.",
    reglages: [
      {
        intitule: "Calcul des congés payés",
        detail: "Décompte sur cinq ou six jours, acquisition par mois et début de la période.",
        href: ficheEtablissement("conges-payes"),
        motsCles: ["cp", "acquisition", "ouvrés", "ouvrables", "période de référence"],
        parEtablissement: true,
      },
      {
        intitule: "Fermetures et périodes bloquées",
        detail: "Les dates où le restaurant ferme et celles où les congés sont refusés.",
        href: ouvrir("/rh/conges", "fermetures"),
        motsCles: ["fermeture annuelle", "période bloquée", "congés imposés", "vacances"],
        parEtablissement: true,
      },
      {
        intitule: "Nombre maximum d'absents en même temps",
        detail: "Activer ou couper, par équipe, la limite d'absents le même jour.",
        href: ouvrir("/rh/conges", "regles"),
        motsCles: ["règles d'absences", "absences simultanées", "limite"],
        parEtablissement: true,
      },
      {
        intitule: "Soldes de départ des congés",
        detail: "Reprendre du bulletin de paie le solde de congés payés de chaque salarié.",
        href: ouvrir("/rh/conges", "soldes"),
        motsCles: ["solde", "compteur", "reprise", "bulletin", "cp"],
        parEtablissement: true,
      },
    ],
  },
  {
    id: "empatements",
    nom: "Empâtements",
    detail: "Les recettes de pâte et ceux qui lancent les fournées.",
    reglages: [
      {
        intitule: "Personnes formées à la pâte",
        detail: "Dire, sur la fiche de chaque personne, si elle peut lancer et clôturer les fournées.",
        href: "/rh/equipe",
        motsCles: ["pâte à pizza", "fournée", "formé", "pizzaiolo"],
      },
      {
        intitule: "Réglages d'une recette de pâte",
        detail: "Pourcentages (eau, sel, huile, levure, biga), perte, capacité du pétrin, température de base, étapes et minuteurs : bouton Réglages de chaque pâte.",
        href: "/empatements",
        motsCles: ["pâton", "biga", "hydratation", "pétrin", "farine", "minuteur", "température"],
      },
    ],
  },
  {
    id: "epicerie",
    nom: "Épicerie",
    detail: "Les prix de vente de l'épicerie.",
    reglages: [
      {
        intitule: "Calcul des prix de vente",
        detail: "Coefficient, TVA et arrondi pour calculer les prix de vente, avec export. Les valeurs ne sont pas gardées d'une visite à l'autre.",
        href: "/epicerie",
        motsCles: ["prix de vente", "coefficient", "tva", "arrondi", "marge", "calculateur"],
      },
    ],
  },
  {
    id: "equipe",
    nom: "Équipe et accès",
    detail: "Les comptes, les rôles et le rattachement de chaque personne.",
    reglages: [
      {
        intitule: "Comptes et rôles de l'équipe",
        detail: "Inviter quelqu'un, changer son rôle et ses établissements, désactiver ou réactiver un compte.",
        href: "/settings/acces",
        motsCles: ["accès", "invitation", "rôle", "utilisateur", "désactiver", "administrateur", "manager"],
      },
      {
        intitule: "Droits particuliers d'une personne",
        detail: "Sur sa fiche : rôle, permissions en plus ou en moins, équipes qu'un responsable gère au planning.",
        href: "/rh/equipe",
        motsCles: ["permissions", "exceptions", "compte et accès", "équipes gérées", "responsable"],
      },
      {
        intitule: "Métiers",
        detail: "La liste des métiers inscrits sur les fiches des employés.",
        href: configPlanning("metiers"),
        motsCles: ["métier", "poste", "fonction"],
        parEtablissement: true,
      },
      {
        intitule: "Rattachement d'une personne",
        detail: "Sur sa fiche : établissements, équipe, métier, nom à la caisse Popina, matricule de paie, présence au registre du personnel.",
        href: "/rh/equipe",
        motsCles: ["fiche employé", "établissement", "équipe", "opérateur popina", "matricule", "registre du personnel"],
      },
    ],
  },
  {
    id: "etablissements",
    nom: "Établissements",
    detail: "L'identité de chaque restaurant et ses jours de fermeture.",
    reglages: [
      {
        intitule: "Créer un établissement",
        detail: "Ajouter un établissement : nom, SIRET, logo, adresse, couleur, convention.",
        href: "/settings/etablissements/new",
        motsCles: ["nouveau", "ajouter", "restaurant"],
      },
      {
        intitule: "Identité et règles sociales",
        detail: "Convention collective, code APE, SIRET, médecine du travail et adresse.",
        href: ficheEtablissement("social"),
        motsCles: ["convention", "ape", "siret", "médecine du travail", "adresse", "hcr"],
        parEtablissement: true,
      },
      {
        intitule: "Jours de fermeture de la semaine",
        detail: "Les jours où l'établissement est fermé chaque semaine, repris par l'accueil, le planning et les réservations.",
        href: ficheEtablissement("fermeture"),
        motsCles: ["fermé", "jour de repos", "ouverture"],
        parEtablissement: true,
      },
      {
        intitule: "Liste des établissements",
        detail: "Retrouver un établissement, actif ou non, et ouvrir sa fiche.",
        href: "/settings/etablissements",
        motsCles: ["bello mio", "piccola mia", "restaurants", "inactif"],
      },
    ],
  },
  {
    id: "evenementiel",
    nom: "Événementiel",
    detail: "Les devis et factures des événements.",
    reglages: [
      {
        intitule: "Devis et factures relus depuis Pennylane",
        detail: "Relancer la lecture des devis et des factures clients faits dans Pennylane.",
        href: "/evenementiel",
        // Comme dans le menu : l'événementiel n'existe qu'à Piccola Mia
        piccola: true,
        motsCles: ["pennylane", "synchroniser", "relire", "devis", "factures clients"],
        parEtablissement: true,
      },
    ],
  },
  {
    id: "finance",
    nom: "Finance et rentabilité",
    detail: "Les charges, les cibles de coût et les simulations.",
    reglages: [
      {
        intitule: "Paie exceptionnelle et pourboires du mois",
        detail: "Mettre à part de la paie courante une prime, un solde de tout compte ou des pourboires centralisés, mois par mois.",
        href: "/analyse/masse-salariale",
        motsCles: ["ppv", "prime", "solde de tout compte", "pourboires", "masse salariale"],
        parEtablissement: true,
      },
      {
        intitule: "Charges fixées à la main",
        detail: "Remplacer le montant d'un poste de charges, avec sa TVA, pour un mois ou pour tous les mois : clic sur le poste.",
        href: "/analyse/charges",
        motsCles: ["loyer", "énergie", "montant à retenir", "correction", "tva", "poste de charge"],
        parEtablissement: true,
      },
      {
        intitule: "Charges relues depuis Pennylane",
        detail: "Relancer la lecture des charges des douze derniers mois dans Pennylane.",
        href: "/analyse/marge",
        motsCles: ["pennylane", "synchroniser", "relire", "résultat", "comptabilité"],
        parEtablissement: true,
      },
      {
        intitule: "Cibles de coût et TVA par défaut",
        detail: "Food cost visé, coût des boissons visé, taux de charges patronales et TVA par défaut.",
        href: "/settings/finance",
        motsCles: ["food cost", "beverage cost", "charges patronales", "tva", "cible", "objectif"],
        parEtablissement: true,
      },
      {
        intitule: "Simulation : régime de croisière",
        detail: "Corriger la structure de coûts (gérants, masse salariale, charges fixes, food cost), les capacités du midi et du soir et les hypothèses.",
        href: ouvrir("/analyse/simulations", "croisiere"),
        motsCles: ["simulateur", "croisière", "charges fixes", "capacité", "hypothèses"],
        parEtablissement: true,
      },
      {
        intitule: "Simulation : salaires de l'équipe",
        detail: "Essayer d'autres salaires pour voir la masse salariale, avec un bouton qui les écrit dans les vrais contrats.",
        href: "/analyse/simulations",
        motsCles: ["simulateur", "salaires", "masse salariale", "tns", "contrats"],
        parEtablissement: true,
      },
    ],
  },
  {
    id: "fournisseurs",
    nom: "Fournisseurs",
    detail: "Les conditions de commande de chaque fournisseur.",
    reglages: [
      {
        intitule: "Conditions de commande d'un fournisseur",
        detail: "Franco, jours de commande et de livraison avec heure limite, contacts qui reçoivent les commandes, équipe qui commande, couleur, code client, paiement, portail.",
        href: "/fournisseurs",
        motsCles: ["franco", "minimum de commande", "jours de livraison", "heure limite", "contact", "portail", "identifiants", "mercuriale"],
      },
    ],
  },
  {
    id: "haccp",
    nom: "HACCP",
    detail: "Le matériel, les produits et les tâches suivis par les autocontrôles.",
    reglages: [
      {
        intitule: "Équipements froids et températures",
        detail: "Frigos, congélateurs, chambres froides et vitrines, avec leur zone et leur plage de température.",
        href: "/haccp/admin/equipments",
        motsCles: ["frigo", "congélateur", "chambre froide", "vitrine", "température", "plage"],
        parEtablissement: true,
      },
      {
        intitule: "Produits référents et durées de conservation",
        detail: "Les produits suivis en traçabilité : fournisseur, code-barres et durée de vie, reprise par l'étiqueteuse.",
        href: "/haccp/admin/products",
        motsCles: ["traçabilité", "dlc", "étiqueteuse", "code-barres", "conservation"],
        parEtablissement: true,
      },
      {
        intitule: "Sondes de température",
        detail: "Rattacher chaque sonde connectée à un équipement, la nommer, l'activer ou la couper.",
        href: "/haccp/admin/probes",
        motsCles: ["sonde", "lorawan", "capteur", "température"],
        parEtablissement: true,
      },
      {
        intitule: "Tâches de nettoyage",
        detail: "Le plan de nettoyage : tâches, zone et fréquence (chaque jour, chaque semaine, chaque mois).",
        href: "/haccp/admin/cleaning",
        motsCles: ["nettoyage", "ménage", "fréquence", "plan de nettoyage"],
        parEtablissement: true,
      },
    ],
  },
  {
    id: "inventaire",
    nom: "Inventaire et stock",
    detail: "Les zones de rangement et le calcul du stock depuis les ventes.",
    reglages: [
      {
        intitule: "Doses automatiques des touches de caisse",
        detail: "Faire proposer la dose de chaque touche de la caisse, puis appliquer celles qui conviennent.",
        href: "/settings/stock",
        motsCles: ["stock et doses", "dose", "popina", "touche", "bouteille"],
        parEtablissement: true,
      },
      {
        intitule: "Sorties de stock depuis les ventes",
        detail: "Recalculer trente jours de sorties de stock d'après les ventes de la caisse.",
        href: "/settings/stock",
        motsCles: ["stock et doses", "recalculer", "popina", "ventes", "stock théorique"],
        parEtablissement: true,
      },
      {
        intitule: "Zones de stockage",
        detail: "Créer, renommer ou supprimer une zone, et choisir les catégories de produits qu'elle montre. Se règle dans un inventaire ouvert.",
        href: ouvrir("/inventaire", "zones"),
        motsCles: ["zone", "rangement", "chambre froide", "réserve", "économat"],
        parEtablissement: true,
      },
    ],
  },
  {
    id: "mon-compte",
    nom: "Mon compte",
    detail: "Ce qui ne concerne que toi.",
    reglages: [
      {
        intitule: "Mes disponibilités par jour",
        detail: "Dire, jour par jour, quand tu es disponible pour travailler.",
        href: "/settings/account",
        motsCles: ["disponibilité", "dispo", "jours"],
      },
      {
        intitule: "Mon profil et mon mot de passe",
        detail: "Photo, téléphone, e-mail de contact, mot de passe et déconnexion.",
        href: "/settings/account",
        motsCles: ["photo", "téléphone", "e-mail", "mail", "mot de passe", "déconnexion", "avatar"],
      },
    ],
  },
  {
    id: "notifications",
    nom: "Notifications",
    detail: "Les alertes reçues sur ton appareil.",
    reglages: [
      {
        intitule: "Notifications sur cet appareil",
        detail: "Activer ou couper les notifications sur le téléphone ou l'ordinateur que tu utilises.",
        href: "/notifications",
        motsCles: ["push", "alertes", "cloche", "téléphone"],
      },
    ],
  },
  {
    id: "objectifs",
    nom: "Objectifs",
    detail: "Les objectifs de chiffre, de budget et d'équipe.",
    reglages: [
      {
        intitule: "Hypothèses du simulateur « Et si… »",
        detail: "Essayer des hypothèses dans le simulateur et mémoriser celles à garder.",
        href: "/objectifs#et-si",
        motsCles: ["et si", "simulation", "hypothèses", "mémoriser"],
        parEtablissement: true,
      },
      {
        intitule: "Objectifs de l'équipe (ancien écran)",
        detail: "Coût des shifts sur les ventes et productivité visée, sur la fiche de l'établissement. Les objectifs suivis au quotidien sont dans « Rythme, budget et emprunts ».",
        href: ficheEtablissement("objectifs-equipe"),
        motsCles: ["coût des shifts", "productivité", "ratio", "masse salariale"],
        parEtablissement: true,
      },
      {
        intitule: "Rythme, budget et emprunts",
        detail: "Plancher du rythme de croisière (couverts, ticket moyen, services), budget par poste, productivité visée de l'équipe, rapport TTC/HT, emprunts et impôt sur les sociétés.",
        href: "/objectifs#reglages",
        motsCles: ["rythme de croisière", "couverts", "ticket moyen", "budget", "seuils", "productivité", "emprunt", "tva", "impôt"],
        parEtablissement: true,
      },
    ],
  },
  {
    id: "paie",
    nom: "Paie",
    detail: "Ce qui prépare le fichier de paie.",
    reglages: [
      {
        intitule: "Codes d'absence pour SILAE",
        detail: "Dire quel code du logiciel de paie correspond à chaque motif d'absence.",
        href: ouvrir("/rh/paie", "codes"),
        motsCles: ["silae", "export", "code", "absence", "cabinet comptable"],
        parEtablissement: true,
      },
      {
        intitule: "Primes, acomptes et indemnités",
        detail: "Les modèles de primes, d'acomptes et d'indemnités, à créer ou à copier d'un autre établissement.",
        href: ficheEtablissement("primes"),
        motsCles: ["prime", "acompte", "indemnité", "modèle"],
        parEtablissement: true,
      },
      {
        intitule: "Repas de l'équipe",
        detail: "La façon d'indemniser les repas (indemnité, avantage en nature, titre restaurant, panier) et sa valeur.",
        href: ficheEtablissement("repas"),
        motsCles: ["repas", "avantage en nature", "indemnité repas", "titre restaurant", "panier"],
        parEtablissement: true,
      },
    ],
  },
  {
    id: "planning",
    nom: "Planning et pointage",
    detail: "Tout ce qui règle le planning de l'équipe, ses alertes et le pointage.",
    reglages: [
      {
        intitule: "Affichage du planning du jour",
        detail: "Grouper par équipe, trier, montrer ou non les absences et les services à pourvoir (sur téléphone ou tablette). Gardé sur ton appareil.",
        href: ouvrir("/rh/planning", "affichage"),
        ecran: "etroit",
        motsCles: ["options d'affichage", "tri", "grouper", "à pourvoir", "vue jour"],
      },
      {
        intitule: "Alertes du planning",
        detail: "Activer chaque contrôle, fixer son seuil et dire s'il bloque la publication.",
        href: configPlanning("alertes"),
        motsCles: ["alerte", "seuil", "repos", "amplitude", "heures", "bloquant", "publication"],
        parEtablissement: true,
      },
      {
        intitule: "Équipes : créer, renommer, supprimer",
        detail: "La liste des équipes de l'établissement (Cuisine, Salle…), sur sa fiche.",
        href: ficheEtablissement("equipes"),
        motsCles: ["équipe", "cuisine", "salle", "renommer", "supprimer"],
        parEtablissement: true,
      },
      {
        intitule: "Équipes : ordre et couleur",
        detail: "L'ordre des équipes et la couleur de leurs barres dans le planning ; on peut aussi en ajouter une.",
        href: configPlanning("equipes"),
        motsCles: ["équipe", "couleur", "ordre", "barres"],
        parEtablissement: true,
      },
      {
        intitule: "Étiquettes de shift",
        detail: "Les postes tenus pendant un shift (Chaud, Froid, Pizza, Bar…) : nom, couleur, équipe et personnes habituelles.",
        href: configPlanning("etiquettes"),
        motsCles: ["étiquette", "poste", "couleur", "shift"],
        parEtablissement: true,
      },
      {
        intitule: "Étiquettes : copier d'un autre établissement",
        detail: "Sur la fiche de l'établissement : importer les étiquettes d'un autre restaurant, en créer ou en supprimer.",
        href: ficheEtablissement("etiquettes"),
        motsCles: ["étiquette", "importer", "poste", "couleur"],
        parEtablissement: true,
      },
      {
        intitule: "Mes indisponibilités",
        detail: "Les moments où tu ne peux pas travailler, vus par ceux qui font le planning.",
        href: ouvrir("/mon-planning", "indisponibilites"),
        motsCles: ["indisponible", "contraintes", "mon planning"],
      },
      {
        intitule: "Modulation du temps de travail",
        detail: "Périodes de modulation ou de lissage : heures de l'année, plafond, plancher et équipes concernées.",
        href: ficheEtablissement("modulation"),
        motsCles: ["modulation", "lissage", "annualisation", "plafond", "plancher", "1607"],
        parEtablissement: true,
      },
      {
        intitule: "Ordre des personnes dans la grille",
        detail: "Monter ou descendre une personne dans le planning de la semaine (sur grand écran).",
        href: ouvrir("/rh/planning", "ordre"),
        ecran: "large",
        motsCles: ["ordre", "classer", "grille", "déplacer"],
        parEtablissement: true,
      },
      {
        intitule: "Ouverture et services",
        detail: "Jours ouverts ou fermés, services du midi et du soir et leurs horaires.",
        href: configPlanning("ouverture"),
        motsCles: ["horaires", "midi", "soir", "jours fermés", "services"],
        parEtablissement: true,
      },
      {
        intitule: "Pauses et heures réelles",
        detail: "Pause posée d'office (durée, shift minimum), unité de pause et saisie des heures réelles par les employés.",
        href: ficheEtablissement("pauses"),
        motsCles: ["pause", "pause automatique", "heures réelles", "préférences"],
        parEtablissement: true,
      },
      {
        intitule: "Pointage",
        detail: "Activer le pointage sur téléphone, enregistrer la position du restaurant, le rayon accepté, la tolérance de retard et l'arrondi.",
        href: configPlanning("pointage"),
        motsCles: ["pointer", "badgeuse", "position", "gps", "rayon", "retard", "tolérance", "arrondi", "contrôle du jour"],
        parEtablissement: true,
      },
      {
        intitule: "Repos compensateurs",
        detail: "Activer le compteur des repos compensateurs.",
        href: ficheEtablissement("compteurs"),
        motsCles: ["compteur", "repos compensateur", "heures supplémentaires"],
        parEtablissement: true,
      },
      {
        intitule: "Semaines favorites",
        detail: "Les semaines types d'une personne : les garder, les appliquer ou les retirer.",
        href: ouvrir("/rh/planning", "semaines"),
        motsCles: ["semaine type", "modèle de semaine", "favori", "roulement"],
        parEtablissement: true,
      },
      {
        intitule: "Services : repas et heure du soir",
        detail: "Le repas posé d'office sur chaque nouveau service et l'heure à partir de laquelle un service compte comme du soir.",
        href: configPlanning("services"),
        motsCles: ["repas par défaut", "soir", "service"],
        parEtablissement: true,
      },
      {
        intitule: "Shifts favoris",
        detail: "Des shifts tout prêts (horaires, équipe, étiquette, pause) proposés à la création.",
        href: configPlanning("favoris"),
        motsCles: ["modèle de shift", "favori", "horaires types"],
        parEtablissement: true,
      },
    ],
  },
  {
    id: "reservations",
    nom: "Réservations",
    detail: "Le cahier de réservations, les plans de salle et le fichier clients.",
    reglages: [
      {
        intitule: "Étiquettes des clients",
        detail: "Les étiquettes du fichier clients, rangées par catégorie : créer une catégorie, choisir sa couleur, la réserver aux managers et à la direction, ajouter, renommer ou retirer une étiquette.",
        href: reglageCahier("etiquettes"),
        roles: ["group_admin", "manager"],
        motsCles: ["étiquettes", "tags", "catégories", "couleur", "allergies", "allergènes", "vip", "liste noire", "notes clients", "fiche client"],
        parEtablissement: true,
      },
      {
        intitule: "Statut des clients",
        detail: "Le statut d'un client selon son nombre de visites (Bon client, Très bon client, Excellent client) : nom, à partir de combien de visites, couleur du visage. Et ce que veulent dire les tags de fréquence.",
        href: reglageCahier("habitues"),
        roles: ["group_admin", "manager"],
        motsCles: ["habitué", "habitués", "statut", "visage", "fréquence", "régulier", "excellent client", "fidèle", "niveau", "venues", "nombre de visites", "fiche client"],
        parEtablissement: true,
      },
      {
        intitule: "Fichier clients",
        detail: "La liste des clients du cahier : chercher une fiche par nom, numéro ou e-mail, l'ouvrir, la corriger, et créer une fiche hors réservation.",
        href: "/reservations/clients",
        roles: ["group_admin", "manager"],
        motsCles: ["clients", "fiche client", "habitués", "bloqué", "étiquettes", "recherche", "nouveau client", "téléphone"],
        parEtablissement: true,
      },
      {
        intitule: "Fichier clients : import depuis Zenchef",
        detail: "Reprendre dans le cahier les clients enregistrés dans Zenchef : une fiche par numéro de téléphone, avec ses étiquettes, ses notes et ses venues passées.",
        href: "/reservations/import-clients",
        roles: ["group_admin"],
        motsCles: ["zenchef", "clients", "importer", "csv", "habitués", "étiquettes", "fichier"],
        parEtablissement: true,
      },
      {
        intitule: "Créneaux et durée d'une table",
        detail: "L'écart entre deux créneaux, les couverts au plus par créneau, la durée d'une table selon la taille du groupe, et les réglages créneau par créneau.",
        href: reglageCahier("creneaux"),
        roles: ["group_admin", "manager"],
        motsCles: ["créneaux", "quart d'heure", "couverts", "limite", "durée d'une table", "en ligne"],
        parEtablissement: true,
      },
      {
        intitule: "Exceptions et fermetures",
        detail: "Un service fermé ou ouvert autrement pour un jour ou une période, et les fermetures exceptionnelles du restaurant, au service près (ouvert le midi, fermé le soir).",
        href: reglageCahier("exceptions"),
        roles: ["group_admin", "manager"],
        motsCles: ["exceptions", "congés", "privatisation", "réveillon", "jour férié", "fermeture"],
        parEtablissement: true,
      },
      {
        intitule: "Horaires et jours d'ouverture",
        detail: "Premier et dernier créneau du midi et du soir, et les services ouverts chaque jour de la semaine.",
        href: reglageCahier("horaires"),
        roles: ["group_admin", "manager"],
        motsCles: ["horaires", "midi", "soir", "jours", "ouvert", "fermé", "semaine"],
        parEtablissement: true,
      },
      {
        intitule: "Places et jardin",
        detail: "Places en salle, sous les pergolas et au jardin ; jardin ouvert, fermé ou selon la saison, fermé quand la pluie est annoncée.",
        href: reglageCahier("places"),
        roles: ["group_admin", "manager"],
        motsCles: ["capacité", "couverts", "jardin", "saison", "été", "hiver", "pluie", "météo", "pergolas", "salle"],
        parEtablissement: true,
      },
      {
        intitule: "Plans de salle",
        detail: "Dessiner les salles et les tables, régler l'ordre des zones et des tables, et leurs heures d'ouverture.",
        href: reglageCahier("plans"),
        roles: ["group_admin", "manager"],
        motsCles: ["plan", "tables", "salle", "atelier", "dessin", "murs", "bar", "ordre", "attribution", "zones", "deuxième service", "heures d'ouverture", "fermer une table"],
        parEtablissement: true,
      },
      {
        intitule: "Prise de réservation : champs obligatoires, groupes, retard",
        detail: "Ce qui doit être rempli pour enregistrer une réservation, les couverts au plus par réservation, le seuil de groupe et le délai de retard.",
        href: reglageCahier("prise"),
        roles: ["group_admin", "manager"],
        motsCles: ["champs obligatoires", "prénom", "téléphone", "e-mail", "groupe", "retard", "alerte", "seuil"],
        parEtablissement: true,
      },
      {
        intitule: "Réservation en ligne : ouverture et lien",
        detail: "Ouvrir ou fermer la réservation sur le site, l'e-mail de confirmation au client (site et cahier), le rappel la veille avec demande de reconfirmation, les règles de la page, son adresse et le code à coller dans le site.",
        href: reglageCahier("en-ligne"),
        roles: ["group_admin", "manager"],
        motsCles: ["site internet", "iframe", "public", "e-mail", "confirmation", "rappel", "reconfirmation", "annulation", "veille", "lien", "wordpress"],
        parEtablissement: true,
      },
      {
        intitule: "Téléphone du restaurant",
        detail: "Le numéro donné aux clients sur la page de réservation, la page de suivi et dans les e-mails.",
        href: reglageCahier("telephone"),
        roles: ["group_admin", "manager"],
        motsCles: ["téléphone", "numéro", "appelez-nous", "ubefone", "appels", "qui appelle", "bandeau"],
        parEtablissement: true,
      },
      {
        intitule: "Zones par service",
        detail: "Pour le midi et pour le soir, ce que chaque zone accepte : proposée en ligne, placée à la main par l'équipe, ou fermée.",
        href: reglageCahier("zones"),
        roles: ["group_admin", "manager"],
        motsCles: ["zones", "salle", "pergolas", "jardin", "en ligne", "à la main"],
        parEtablissement: true,
      },
    ],
  },
  {
    id: "tablette",
    nom: "Tablette",
    detail: "La tablette partagée du restaurant.",
    reglages: [
      {
        intitule: "Code tablette de chaque personne",
        detail: "Le code à quatre chiffres qui identifie quelqu'un sur la tablette, sur sa fiche.",
        href: "/rh/equipe",
        motsCles: ["code", "pin", "quatre chiffres", "identifier"],
      },
      {
        intitule: "Mode tablette sur cet appareil",
        detail: "Faire de cet appareil la tablette partagée et choisir le délai avant la déconnexion.",
        href: ouvrir("/settings/account", "tablette"),
        motsCles: ["tablette partagée", "déconnexion automatique", "délai", "veille"],
      },
    ],
  },
];

/** Modules en ordre alphabétique, réglages en ordre alphabétique dans chaque module */
export const MODULES_PARAMETRES: ModuleParametres[] = CATALOGUE
  .map((m) => ({ ...m, reglages: [...m.reglages].sort((a, b) => comparer(a.intitule, b.intitule)) }))
  .sort((a, b) => comparer(a.nom, b.nom));

/* ── Recherche et droits ───────────────────────────────── */

/**
 * Recherche sans accents ni casse : chaque mot tapé doit se retrouver dans le nom du module, l'intitulé, le détail
 * ou les mots-clés du réglage. Un module dont le nom contient tout le texte garde tous ses réglages.
 */
export function chercherReglages(modules: ModuleParametres[], texte: string): ModuleParametres[] {
  const mots = sansAccent(texte).split(/\s+/).filter(Boolean);
  if (mots.length === 0) return modules;
  const sortie: ModuleParametres[] = [];
  for (const m of modules) {
    const nom = sansAccent(m.nom);
    if (mots.every((mot) => nom.includes(mot))) { sortie.push(m); continue; }
    const reglages = m.reglages.filter((r) => {
      const champs = sansAccent([m.nom, r.intitule, r.detail, ...(r.motsCles ?? [])].join(" "));
      return mots.every((mot) => champs.includes(mot));
    });
    if (reglages.length > 0) sortie.push({ ...m, reglages });
  }
  return sortie;
}

/** L'adresse sans ses paramètres ni son ancre : c'est elle que les droits connaissent */
const adresseNue = (href: string) => href.split(/[?#]/)[0];

/** Ne garde que les réglages dont l'adresse est permise, puis les modules qui en ont encore */
export type ContexteParametres = { role: "group_admin" | "manager" | "equipier"; can: (permission: string) => boolean; large: boolean; caisse: boolean; piccola?: boolean };
export function modulesVisibles(modules: ModuleParametres[], peutOuvrir: (href: string) => boolean, c?: ContexteParametres): ModuleParametres[] {
  // Le droit d'ouvrir la page ne suffit pas toujours : certains écrans de réglage sont plus stricts que leur page
  const utilisable = (r: ReglageCatalogue) => !c || (
    (!r.roles || r.roles.includes(c.role)) && (r.permissions ?? []).every(c.can)
    && (!r.ecran || (r.ecran === "large") === c.large) && (!r.caisse || c.caisse) && (!r.piccola || !!c.piccola));
  return modules
    .map((m) => ({ ...m, reglages: m.reglages.filter((r) => peutOuvrir(adresseNue(r.href)) && utilisable(r)) }))
    .filter((m) => m.reglages.length > 0);
}
