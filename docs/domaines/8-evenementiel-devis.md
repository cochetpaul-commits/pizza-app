# Événementiel, devis et factures clients

## En une phrase

Tout ce qui concerne les prestations vendues hors service courant (mariages, séminaires, traiteur) à Piccola Mia :
le calendrier des événements avec leur fiche, et les devis et factures clients, aujourd'hui lus chaque matin dans
Pennylane et comptés dans le chiffre d'affaires.

Le domaine contient deux générations d'écrans qui cohabitent :

- **Mars 2026, saisie dans l'appli** : `/evenements` (calendrier et fiches), `/clients` (carnet), `/devis` et
  `/clients/factures` (devis et factures tapés dans l'appli, avec PDF maison).
- **30 octobre 2026, lecture de Pennylane** : `/evenementiel` (« Devis et factures »). Les devis et factures sont
  désormais faits dans Pennylane (dossier SARL I Fratelli) ; l'appli les recopie et les affiche.

`/evenementiel` n'est donc pas la nouvelle version de `/evenements` : ce sont deux choses différentes.
`/evenements` reste l'écran vivant pour l'organisation d'un événement (date, couverts, recettes, documents).
`/evenementiel` remplace dans les faits `/devis` et `/clients/factures`, qui sont encore dans le menu mais ne sont
branchés ni sur Pennylane ni sur le chiffre d'affaires (voir « Pièges »).

## Pages

| Adresse | À quoi elle sert | Qui y a accès (vérifié dans le code) |
|---|---|---|
| `/evenementiel` | « Devis et factures » : liste des devis, factures et avoirs Pennylane sur une période, quatre tuiles (facturé HT, encaissé, à encaisser, devis en attente), recherche, lien vers le PDF Pennylane, bouton « Relire Pennylane ». Vide avec un message si l'établissement choisi n'est pas Piccola Mia | Direction et managers (`RequireRole` + `rbac.ts`) |
| `/evenements` | Calendrier du mois, prochain événement, indicateurs, liste des événements ; affiche aussi les congés de l'équipe sur le calendrier | Garde de page : direction et équipiers. Table d'accès `rbac.ts` : direction et managers. Les deux s'appliquent : voir « Pièges » |
| `/evenements/new` | Créer un événement (`EventForm`) | Idem `/evenements` |
| `/evenements/[id]` | Fiche d'un événement : identité, client, contact, prix de vente TTC, recettes liées avec coût, documents PDF | Idem `/evenements` |
| `/clients` | Carnet clients de l'événementiel (particulier ou entreprise), sans rapport avec le fichier clients du cahier de réservations | Direction seulement (garde de page) |
| `/devis`, `/devis/new`, `/devis/[id]` | Ancienne saisie de devis dans l'appli : lignes, TVA, acompte, statut, PDF, bouton « Convertir en facture » | Direction seulement |
| `/clients/factures`, `/clients/factures/new`, `/clients/factures/[id]` | Ancienne saisie de factures clients dans l'appli (création libre ou depuis un devis avec `?devis_id=`), PDF | Direction seulement |

Menu : le groupe « Événementiel » n'apparaît que sur Piccola Mia, pour direction et managers
(`src/components/layout/SidebarNav.ts`), avec cinq entrées : Devis et factures, Événements, Carnet clients, Devis,
Factures clients. Dans Paramètres, le module « evenementiel » n'a qu'un réglage : relire Pennylane
(`src/lib/parametres.ts`).

## Routes serveur

| Route | Rôle |
|---|---|
| `GET /api/evenementiel?etablissement_id&from&to` | Rend les lignes non archivées de `evenementiel_pennylane` sur la période et les totaux (les factures annulées sont exclues des totaux). Contrôle l'accès à l'établissement |
| `POST /api/evenementiel` | Relance la lecture de Pennylane à la demande (bouton « Relire Pennylane »). Direction et managers |
| `GET /api/cron/pennylane-evenementiel` | Tâche du matin (voir plus bas). Protégée par le secret des tâches planifiées (`src/lib/cronAuth.ts`) |
| `POST /api/devis/pdf` | Fabrique le PDF d'un ancien devis de l'appli (tables `devis`, `devis_lignes`, `clients`) |
| `POST /api/factures/pdf` | Fabrique le PDF d'une ancienne facture client de l'appli (tables `factures`, `facture_lignes`, `clients`) |

**Le dossier `src/app/api/factures` est partagé entre deux domaines.** Seul `factures/pdf` appartient à celui-ci
(factures clients). Les cinq autres routes (`alias`, `en-attente`, `ignorer`, `prix-a-valider`, `rapprocher`)
travaillent sur les factures d'achat des fournisseurs (`supplier_invoices`, `supplier_offers`,
`ingredient_supplier_refs`…) et relèvent du domaine Achats et factures fournisseurs.

Il n'existe aucune route serveur pour les événements eux-mêmes : `/evenements` et `EventForm` lisent et écrivent
la base directement depuis le navigateur, avec le compte connecté.

## Tables et fonctions de la base

| Nom | Rôle | Lue / écrite par |
|---|---|---|
| `evenementiel_pennylane` | Copie des devis et factures clients de Pennylane (clé : type + identifiant Pennylane) : numéro, client, dates, HT, TTC, statut, payé, reste dû, objet, lien PDF, devis d'origine, avoir. Créée le 30/10/2026 | Écrite seulement par `syncEvenementiel` (serveur). Lue par `/api/evenementiel`, et par `/api/analyse/marge`, `/api/analyse/charges`, `/api/pilotage/point` pour le chiffre d'affaires |
| `events` | Un événement : nom, type, date, heure, lieu, couverts, établissement (`both` / `bellomio` / `piccola`), statut (`prospect` par défaut), contact, prix de vente, `client_id` | `EventForm`, `/evenements`, accueil de l'établissement (prochains événements), `/clients` |
| `event_recipes` | Recettes liées à un événement, avec portions et coût par portion figé à l'enregistrement | `EventForm` (supprime tout puis réécrit à chaque enregistrement) |
| `event_documents` | Fiche d'un document joint : nom, type, adresse du fichier, taille | `EventForm` |
| Dossier de fichiers `event-documents` | Les PDF joints aux événements, rangés sous `identifiant du compte / identifiant de l'événement / horodatage.pdf` | `EventForm` |
| `clients` | Carnet clients de l'événementiel | `/clients`, `EventForm` (création ou mise à jour automatique à l'enregistrement d'un événement), anciens devis et factures |
| `devis`, `devis_lignes` | Anciens devis saisis dans l'appli | `/devis/*`, `/clients/factures/new`, `/api/devis/pdf` |
| `factures`, `facture_lignes` | Anciennes factures clients saisies dans l'appli | `/clients/factures/*`, `/api/factures/pdf` |
| `next_devis_numero(etab_id)`, `next_facture_numero(etab_id)` | Prochain numéro (`DEV-année-001`, `FAC-année-001`) par établissement | Écrans de création |
| `devis_replace_lignes`, `facture_replace_lignes` | Remplacent toutes les lignes d'un devis ou d'une facture en une seule opération (03/09/2026, pour ne plus perdre de lignes si l'écriture échoue en route) | Écrans de modification |
| `absences`, `employes` (autre domaine) | Congés affichés sur le calendrier des événements | `/evenements` en lecture |
| `kitchen_recipes`, `recipes` (autre domaine) | Recettes proposées dans la fiche événement, avec leur coût | `EventForm` en lecture |

Migrations : `20260309100000_events.sql`, `20260318000000_stabilisation.sql` (table `clients`),
`20260322_devis_factures.sql`, `20260322_events_rls_fix.sql`, `20260408000000_shared_rls_authenticated.sql`,
`20261030170000_evenementiel_pennylane.sql`, `20261222000000_securite_acces_anonymes.sql`,
`20261223220000_rangement_droits.sql`.

## Tâches automatiques

Une seule : `/api/cron/pennylane-evenementiel`, tous les jours à 6 h 20 UTC (`vercel.json`), vingt minutes après
la récupération des factures d'achat (`/api/pennylane/sync`, 6 h 00).

Ce qu'elle fait, dans l'ordre :

1. refuse si l'appel ne vient pas du planificateur, ou si la clé Pennylane de Piccola Mia n'est pas configurée ;
2. pour chaque établissement dont le nom court contient « piccola », lance `syncEvenementiel` ;
3. `syncEvenementiel` lit dans Pennylane tous les devis, les factures clients depuis le 1er janvier 2025 et la
   liste des clients ; ne garde que les devis datés depuis 2025 et les factures qui ne sont plus des brouillons ;
   aplatit les textes libres ; puis écrit le tout dans `evenementiel_pennylane` par paquets de 200, en remplaçant
   la ligne existante quand le document est déjà connu.

Elle ne supprime jamais rien : un document supprimé dans Pennylane reste dans la table. Un document archivé dans
Pennylane est marqué `archive` et disparaît des écrans et des totaux. Rien n'est écrit dans Pennylane : le fichier
`src/lib/pennylane/api.ts` ne sait que lire.

## Fichiers clés (bibliothèques de règles, composants principaux, tests)

- `src/lib/pennylane/syncEvenementiel.ts` : la recopie Pennylane vers la base, et la date de départ `DEPUIS`.
- `src/lib/pennylane/api.ts` : `getQuotes`, `getCustomerInvoices`, `getCustomers` (lecture seule). Le reste du
  fichier sert aux factures d'achat et aux charges (autres domaines).
- `src/lib/pennylane/texte.ts` : `texteBrut`, qui transforme les textes mis en forme de Pennylane en texte simple.
  Test : `src/lib/__tests__/texteBrut.test.ts`. C'est le seul test du domaine.
- `src/components/evenementiel/Evenementiel.tsx` : l'écran « Devis et factures », à la charte actuelle.
- `src/components/evenementiel/useEvenementiel.ts` : chargement des lignes et des totaux ; réutilisé par
  `src/components/analyse/ChiffreAffaires.tsx`. Ne charge rien hors Piccola Mia.
- `src/components/EventForm.tsx` (près de 1 000 lignes) : toute la fiche événement, y compris l'envoi et
  l'ouverture des documents.
- `src/app/evenements/page.tsx` (900 lignes) : calendrier et liste.
- `src/lib/devisPdf.tsx`, `src/lib/facturePdf.tsx` : mise en page des PDF des anciens devis et factures.

## Décisions prises et pourquoi (liste datée quand la date est connue)

- **09/03/2026** : création de la section Événements (fiches, recettes liées, documents PDF).
- **15/03/2026** : carnet clients `/clients`.
- **22/03/2026** : module devis et factures saisis dans l'appli ; les événements deviennent visibles par tous les
  comptes connectés et non plus seulement par celui qui les a créés ; la fiche client se crée toute seule à
  l'enregistrement d'un événement ; le prix de vente de l'événement est libellé TTC.
- **02/04/2026** : `/evenements` ouvert aux équipiers de Piccola Mia (garde de page seulement, voir « Pièges »).
- **21/07/2026** : pizzas et cocktails ayant rejoint `kitchen_recipes`, la fiche événement va y chercher ses
  recettes (les pâtes restent dans `recipes`).
- **03/09/2026** : les lignes de devis et de facture sont remplacées en une seule opération côté base.
- **30/10/2026** : les devis et factures clients sont faits dans Pennylane ; l'appli les lit chaque matin, les
  affiche dans `/evenementiel` et compte les factures (hors annulées et archivées) dans le chiffre d'affaires et
  le résultat de Piccola Mia, à la date de facture. Rien n'est écrit dans Pennylane ; le rapprochement des
  virements reste dans Pennylane.
- **30/10/2026** : les devis sont lus sans filtre de date puis triés après lecture, parce que Pennylane refuse un
  filtre de date sur les devis.
- **22/12/2026** : le dossier `event-documents` devient privé (plus de lecture sans connexion). `EventForm`
  n'ouvre plus l'adresse enregistrée : il en tire le chemin du fichier (`cheminDocument`) et demande pour chaque
  document un lien temporaire d'une heure avec le compte connecté (`createSignedUrls`).
- **23/12/2026** : les quatre fonctions de numérotation et de remplacement de lignes ne sont plus appelables
  sans connexion (migration de rangement des droits).

## Pièges à éviter

- **Deux systèmes de devis et factures.** `/devis` et `/clients/factures` écrivent dans les tables de l'appli
  (`devis`, `factures`) ; `/evenementiel` et le chiffre d'affaires lisent `evenementiel_pennylane`. Une facture
  saisie dans l'ancien écran n'arrive ni dans Pennylane ni dans le CA. Ne pas additionner les deux.
- **Accès à `/evenements`.** Jusqu'au 25/12/2026, la garde de la page (direction et équipiers) et la table
  d'accès `rbac.ts` (direction et managers) se contredisaient : seule la direction passait. Sur la branche
  `claude/vibrant-keller-h09nrg`, la garde est alignée sur direction et managers (pas en ligne, en attente de
  l'accord de Paul). La fiche montre un prix de vente et des coûts : pas d'équipiers (règle 11).
- **Tables ouvertes (relevé en base le 25/12/2026).** `devis`, `devis_lignes`, `factures`, `facture_lignes` :
  lecture et écriture pour tout compte connecté. `clients` : lecture pour tout compte connecté, écriture direction.
  `events`, `event_recipes`, `event_documents` : lecture et écriture pour tout compte connecté. Migration préparée,
  non appliquée, pour les cinq premières : `20261229100000_devis_factures_clients_acces.sql` (retour arrière
  fourni). Les trois tables d'événements restent à décider avec la discussion Sécurité : l'accueil de
  l'établissement lit `events` pour tous les comptes. Tant que l'écriture de `clients` reste réservée à la
  direction, un manager qui enregistre un événement ne crée pas la fiche client, sans message.
- **Adresse enregistrée des documents.** `event_documents.file_url` contient toujours une adresse publique, qui
  ne répond plus depuis que le dossier est privé. Elle ne sert qu'à retrouver le chemin. Ne jamais l'afficher ni
  l'envoyer telle quelle ; passer par un lien temporaire.
- **Lien temporaire d'une heure.** Une fiche événement restée ouverte plus d'une heure donne des liens morts :
  il faut recharger la page.
- **Supprimer un document** efface sa fiche dans `event_documents`, pas le fichier dans le dossier. Supprimer un
  événement efface ses fiches de documents (cascade) mais laisse aussi les fichiers.
- **PDF Pennylane.** Le lien « PDF » de `/evenementiel` est l'adresse publique fournie par Pennylane, recopiée
  telle quelle : elle n'est pas protégée par l'appli.
- **Routes PDF.** `/api/devis/pdf` et `/api/factures/pdf` n'exigeaient que d'être connecté. Corrigé sur la
  branche le 25/12/2026 (direction seulement, comme les écrans), pas encore en ligne. La correction ne suffit pas
  sans la migration ci-dessus : les tables elles-mêmes sont lisibles depuis le navigateur.
- **Piccola Mia en dur.** La tâche et l'écran reconnaissent l'établissement par « piccola » dans son nom court,
  et utilisent toujours la clé Pennylane de Piccola Mia. Un événement facturé par Bello Mio n'apparaît nulle part.
- **Deux façons de désigner l'établissement.** `events.establishment` est un texte (`both`, `bellomio`,
  `piccola`) ; `devis`, `factures`, `clients` et `evenementiel_pennylane` portent `etablissement_id`. Le carnet
  `/clients` n'est pas filtré par établissement.
- **Numérotation.** `next_devis_numero` prend le plus grand numéro de l'année et ajoute un : deux créations au
  même instant peuvent recevoir le même numéro (aucune contrainte d'unicité vue dans les migrations).
- **Coût des recettes figé.** `event_recipes.cost_per_portion` est copié à l'enregistrement ; il ne suit pas les
  changements de prix tant que la fiche n'est pas réenregistrée.
- **Charte.** Seul `/evenementiel` suit la direction artistique du 29/10/2026. `/evenements`, `EventForm`,
  `/devis` et `/clients/factures` gardent leurs styles d'origine (couleurs locales, dégradé du calendrier).
- **Homonymes.** `/clients` (carnet événementiel) n'a rien à voir avec `reservation_clients` (fichier du cahier).
  `src/app/api/factures` mélange factures clients (`pdf`) et factures d'achat (tout le reste).

## Liens avec les autres domaines

- **Pilotage, chiffre d'affaires et résultat** : `evenementiel_pennylane` est lue par `/api/analyse/marge`,
  `/api/analyse/charges` et `/api/pilotage/point` ; l'écran Chiffre d'affaires renvoie vers `/evenementiel`.
- **Achats et factures fournisseurs** : même bibliothèque Pennylane (`api.ts`), même dossier de routes
  `api/factures`, tâche voisine `/api/pennylane/sync`.
- **Recettes et Carte** : la fiche événement puise dans `kitchen_recipes` et `recipes` et renvoie vers les fiches.
- **RH et planning** : le calendrier des événements affiche les congés (`absences`).
- **Accueil de l'établissement** : bloc « Prochains événements » (`AccueilEtablissement.tsx`, lit `events`).
- **Sécurité et droits** : migrations du 22 et du 23/12/2026, `rbac.ts`, `src/middleware.ts`.
- **Réservations** : aucun lien dans le code, malgré le mot « clients » commun.

## À vérifier (ce dont tu n'es pas sûr)

- **État de la base en production.** Le commit du 22/12/2026 dit que la migration de sécurité était « préparée,
  non appliquée en production » ; un commit du 23/12 dit que le rangement des droits est « déjà appliqué en
  base ». Je n'ai pas interrogé la base : à confirmer que le dossier `event-documents` est bien privé en
  production. Le code, lui, fonctionne dans les deux cas (un lien temporaire marche aussi sur un dossier public).
- **Accès réel des managers et des équipiers à `/evenements`** : conclusion tirée du code, pas testée avec un
  compte. Si elle se confirme, décider qui doit y entrer et aligner la garde de page et `rbac.ts`.
- **Droits d'écriture sur `clients`** : la migration de mars 2026 réserve l'écriture aux rôles « admin »,
  « direction », « group_admin ». Je n'ai pas trouvé de migration qui la change ; si elle est toujours en place,
  un compte non direction qui enregistre un événement ne crée pas la fiche client, sans message d'erreur.
- **`devis_replace_lignes` et `facture_replace_lignes`** : leur création n'est dans aucun fichier de migration
  (seuls leurs droits le sont, le 23/12/2026). Elles ont dû être créées directement en base : leur contenu exact
  n'est pas vérifiable depuis le dépôt.
- **Usage réel des anciens écrans** `/devis`, `/clients/factures` et `/clients` : contiennent-ils des documents
  utiles, ou peuvent-ils sortir du menu ? Aucune décision écrite trouvée (rien dans `DECISIONS.md`).
- **Documents supprimés dans Pennylane** : ils restent dans `evenementiel_pennylane` et donc dans le CA. Je n'ai
  pas vérifié si Pennylane permet réellement de supprimer une facture finalisée (normalement non, on fait un avoir).
- **Avoirs** : ils sont affichés comme « Avoir » et additionnés avec les factures ; je n'ai pas vérifié que
  Pennylane les envoie bien avec un montant négatif.
- **Variable de la clé Pennylane de Piccola Mia** : `api.ts` accepte deux noms de variable, dont un avec une
  faute de frappe (un seul « n »). À vérifier lequel est réellement renseigné dans Vercel avant tout ménage.
- `DECISIONS.md` et `AUDIT.md` ne disent presque rien de ce domaine ; `CLAUDE.md` décrit `/evenements` en une
  ligne et ne mentionne ni `/evenementiel`, ni `/devis`, ni `/clients/factures`, ni `evenementiel_pennylane`.
