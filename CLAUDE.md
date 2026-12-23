# CLAUDE.md — Pizza App

## Projet

App de gestion pour restaurants iFratelli Group (Bello Mio + Piccola Mia).
Recettes, ingredients, fournisseurs, commandes, evenements, pilotage, RH/planning, finances.

## Stack

- **Next.js 16** App Router, **React 19**, **TypeScript 5** strict
- **Supabase** (PostgreSQL + Auth + Storage)
- **CSS inline** (pas de Tailwind en runtime). Max-width 900px, pas d'emoji sauf demande explicite
- **Fonts** : Oswald 700 pour titres (#1a1a1a), DM Sans pour body, Cormorant Garamond pour display
- **Couleurs** : terracotta #D4775A, creme #f2ede4, dark #1a1a1a, border #ddd6c8, muted #999
- **PDF** : `@react-pdf/renderer` (generation), `pdfjs-dist` (parsing)
- **DnD** : `@hello-pangea/dnd`
- **Deploiement** : Vercel (auto-deploy main + develop)

## Commandes

```bash
npm run dev            # Serveur dev
npm run build          # Build prod
npm run lint           # ESLint
npm run build:check    # ESLint --max-warnings 0 + build (bloque push main)
```

## Pre-push hook

`.githooks/pre-push` execute `npm run build:check` sur push vers main.
Activer : `git config core.hooksPath .githooks`

## Variables d'environnement (.env.local)

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
OPENWEATHER_API_KEY
```

## Architecture cle

### Routes principales

| Route | Description |
|---|---|
| `/carte` | Carte : touches Popina (prix, cout, food cost, lien fiche/produit), fiches techniques, preparations, vue equipe. Remplace /recettes, /catalogue, /admin/popina-catalogue (redirections) |
| `/recettes/*` | Recettes v2 (pizza, cuisine, cocktail, empatement) |
| `/ingredients` | Catalogue ingredients |
| `/fournisseurs` | Fiches fournisseurs |
| `/invoices/{supplier}` | Import factures (9 fournisseurs) |
| `/commandes` | Commandes fournisseurs |
| `/reservations` | Cahier de reservations (Bello Mio) : journee midi/soir, fichier clients reconnus par leur numero. Tables `reservations`, `reservation_clients` lues et ecrites par `/api/reservations` uniquement (pas d'acces navigateur). Regles dans `src/lib/reservations.ts`. Plans de salle (salles en metres, tables rondes/carrees/rectangles en cm, decor) dans `src/lib/reservationsPlan.ts`, ranges dans `etablissement_params` (cle `reservations_plan`), ecrits par `/api/reservations/plan` ; atelier de dessin `AtelierPlan.tsx` ouvert dans le cahier (`/reservations?reglage=atelier`, bouton du cadre « Plans de salle » des réglages), vue de service `PlanSalle.tsx`. Le plan porte aussi les groupes de tables (`groupes` : tables d'une même salle à réunir, couverts mini et maxi, en ligne ou non), l'ordre d'attribution (`ordre` : tables et groupes, clé `g:` + identifiant) et les tables bloquées (`bloquee`) : `proposerTables` prend le moins de places vides puis le premier dans l'ordre, ne propose jamais une table bloquée, et ne réunit que les groupes définis dès qu'il en existe un. Réservation en ligne : page publique `/reserver?etab=bello_mio` (`ReserverEnLigne.tsx`, sans menu ni connexion, pour une iframe du site), servie par `/api/public/reservations` (seule route ouverte sans jeton, sous verrou `reservation_verrous`), règles dans `src/lib/reservationsPublic.ts` ; fermée tant que `enLigne.ouvert` n'est pas activé dans les réglages du cahier (`/reservations/reglages?reglage=en-ligne`). Suivi par le client : chaque réservation porte un `jeton` secret (jamais rendu au cahier) ; l'e-mail de confirmation mène à `/reserver/suivi?r=<jeton>` (`SuiviReservation.tsx`), servie par `/api/public/reservations/suivi` (annuler, reconfirmer), le rappel de la veille (`enLigne.rappel`, cron `/api/cron/reservations-rappel`) fait passer la réservation « à reconfirmer », et `reservation_journal` (serveur seulement) garde la trace des envois, sans doublon grâce à son index unique, que la fiche du cahier montre en clair (`journalEnClair`) ; l'origine des liens vient de `NEXT_PUBLIC_SITE_URL` (sans elle, ni lien ni rappel) ; le lien s'éteint trente jours après le repas, le jeton est renouvelé quand l'adresse e-mail change, et le PATCH du cahier refuse (409) d'écraser un état changé entre-temps (`statut_avant`, `suiteModification`). Jardin : réglage `jardin` (Réglages, « Places ») à trois positions, ouvert, fermé ou selon la saison (`saison` en « MM-JJ », chaque année, peut passer le 31 décembre), plus l'option « fermer quand la pluie est annoncée » (`pluie.types` : familles de temps du pictogramme de `meteo_daily`, seule donnée de pluie gardée) ; une seule règle pure, `jardinDu(jour, service, reglages)`, dit s'il sert et pourquoi, et tout passe par elle (tuiles et alertes du cahier, `proposerTables`, `tableEnLigne`, route publique) ; les prévisions sont lues côté serveur seulement (`lirePrevisions` dans `acces.ts`) et rendues dans `reglages.previsions` (jamais enregistrées ; lecture en échec, jour sans prévision, jour passé ou prévision de plus de 36 heures d'après la colonne `maj` de `meteo_daily` : le jardin suit sa position, et le cahier écrit « Météo non lue » quand elle était attendue, `meteoManquante`) ; les réglages ne s'écrivent que par `ecrireReglages` (garde de version sur `updated_at`) ; un manager rouvre un service malgré la pluie depuis le haut du cahier (`/api/reservations/jardin`, liste `malgrePluie`) ; l'ancien `jardinOuvert` se lit encore (vrai = ouvert, faux = fermé). Fichier clients repris de Zenchef : écran `/reservations/import-clients` (`ImportClients.tsx`, direction seulement, ouvert depuis Paramètres) qui lit le CSV dans le navigateur et envoie les fiches par lots à `/api/reservations/clients/import` (une fiche par numéro, revalidée par le serveur, jamais de doublon ni de venues comptées deux fois ; une fiche créée par le cahier, ou importée puis corrigée dans le cahier, garde son nom et sa note : `ecritureCahier` retire alors la marque `source` ; l'accord pour les e-mails suit l'adresse et tombe quand elle change), règles dans `src/lib/reservationsImport.ts` ; la fiche client du cahier montre venues d'avant le cahier, étiquettes, « déjà pas venu », « Client bloqué », langue et accord pour les e-mails d'information, jamais la page publique; Menu de la pastille d'état (liste du jour) : toucher la pastille ou le liseré ouvre `MenuFlottant` (`src/components/ui/MenuFlottant.tsx`, placement dans `src/lib/menuFlottant.ts`) sans ouvrir la fiche ; les états proposés viennent de la règle pure `etatsProposes` et passent par `changerStatut` ; s'y ajoutent modifier, dupliquer (fiche préremplie, prop `modele`, date à choisir), fiche client et appel. Téléphone du restaurant : réglage `telephoneRestaurant` (normalisé, vide par défaut, fusionné par `fusionnerTelephoneRestaurant`), saisi dans les réglages du cahier ; avec lui, pages publiques, messages « appelez-nous » (`avecTelephone`) et e-mails donnent le numéro ; aucun numéro n'est écrit dans le code. Réglages du cahier : page `/reservations/reglages` (`Reglages.tsx`, cadre générique `CadreReglage.tsx`, managers et direction), un cadre par sujet (clés `CADRES_REGLAGES` : horaires, creneaux, places, zones, prise, exceptions, en-ligne, telephone ; plus `plans` et `clients` qui mènent ailleurs), chacun avec son bouton « Enregistrer » qui n'envoie que ses champs (brouillons, contrôles et corps envoyés dans `src/lib/reservationsReglages.ts`) ; le PUT `/api/reservations/reglages` part toujours des réglages de la base (ce qui n'est pas envoyé est gardé), refuse (409, `conflit` + `cadreChange`) un cadre changé sur un autre poste depuis le début de la saisie (`cadre` + `vu` : la date lue quand le brouillon a commencé, gardée dans `SaisieReglages.vus`, jamais celle des réglages relus ; sur ce refus l'écran abandonne le brouillon et montre la base), n'envoie les places à Objectifs que si elles ont changé à l'écran, et note dans `reglages.modifs` qui a changé chaque cadre et quand (`cadresChanges`, prénom de la fiche employé, jamais d'e-mail ; affiché par `miseAJourEnClair`) ; `?reglage=<cle>` descend sur le cadre et le met en évidence, et les anciennes adresses `/reservations?reglage=` suivies de `reglages`, `en-ligne` ou `plans` y renvoient. Échanges avec le client (25/12/2026 ; règles pures dans `src/lib/reservationsEchanges.ts`, fenêtres dans `FenetresEchanges.tsx`, ouvertes depuis le menu de la pastille et depuis la fiche ; une ligne du menu grisée dit pourquoi, `inactif` de `MenuFlottant`) : « Envoyer un message » (`/api/reservations/message` : texte libre de 500 caractères, aperçu, 5 par réservation et par jour et 50 par jour pour tout l'établissement, comptés au journal par `envoyerMessage` ; adresse et jeton relus ensemble juste avant l'envoi, `adresseEtJeton` ; une réservation qui ne tient plus n'est ni rappelée comme à venir ni accompagnée du lien), seulement avec une adresse sur la réservation et `enLigne.emails` allumé ; « Proposer un nouvel horaire » (`/api/reservations/proposition` : POST avec `verifier: true` rend les alertes du cahier sans rien envoyer, POST envoie, DELETE retire) : la proposition est rangée sur la réservation (`proposition_jour`, `proposition_heure`, `proposition_le`, une seule à la fois), le client répond sur sa page de suivi (`accepter_horaire`, `garder_horaire`, écriture conditionnelle ; la table est retirée si elle n'est plus libre, `tableApresAcceptation`), elle s'éteint seule quand l'heure d'origine ou l'heure proposée est passée (`etatProposition`), et le PATCH du cahier la vide quand le jour, l'heure, l'adresse ou l'état changent (`propositionCaduque`), comme l'annulation par le client ; la fiche d'une réservation restée ouverte compare ce qu'elle enregistre à sa lecture d'ouverture et ne s'enregistre plus si jour, heure, table ou état ont changé entre-temps (`ficheDepassee`) ; le journal a quatre types de plus, `message`, `proposition`, `proposition_acceptee`, `proposition_refusee` (`TYPES_JOURNAL`). Fiche client modifiable : `FicheClientCahier.tsx` et `/api/reservations/clients` (GET : fiche, dernières réservations, étiquettes déjà utilisées ; PATCH validé par `validerFicheClient` puis `ecritureFicheClient`), bornée à l'établissement en cours ; bloquer, débloquer et changer les étiquettes : managers et direction ; le numéro ne s'y change pas ; un nouvel import ne remet ni « bloqué » ni l'accord pour les e-mails sur une fiche déjà importée une fois (`importe_le`). Les fenêtres du cahier passent par `Fenetre` (`commun.tsx` : prend et garde le clavier, ne se ferme pas sur un clic commencé dedans). Les colonnes communes aux routes du cahier sont dans `src/app/api/reservations/lignes.ts` : `avecProposition` relit sans les colonnes de la proposition tant que la migration `20261225100000_reservations_messages.sql` n'est pas appliquée (message et proposition répondent alors 409, le reste du cahier marche) |
| `/evenements` | Evenements (mariage, seminaire...) |
| `/pilotage` | KPIs, CA, marges |
| `/finances` | P&L, food cost |
| `/rh/equipe` | Liste employes |
| `/rh/employe/[id]` | Fiche employe (identite, contrat, absences, admin) |
| `/rh/rapports` | Bilans mensuels, export SILAE |
| `/plannings` | Planning hebdo drag & drop |
| `/admin` | Utilisateurs, roles |
| `/settings` | Paramètres : une tuile par module, rangées comme le menu (sections de `RANGEMENT`) ; `/settings/module/[id]` liste les réglages du module, et pour Équipe une tuile par personne (`src/components/parametres/Parametres.tsx`). Catalogue dans `src/lib/parametres.ts` (tout nouveau réglage s'y ajoute). Un réglage ouvert à l'intérieur d'une page (volet, fenêtre, onglet) s'ouvre seul avec `?reglage=<cle>` (`src/hooks/useReglageDemande.ts`). Chacun n'y voit que ce que `canAccess` lui permet |

### Composants v2 vs legacy

**TOUJOURS modifier les composants v2** pour les changements sur les recettes :
- `src/components/v2/PizzaFormV2.tsx`, `CuisineFormV2.tsx`, `CocktailFormV2.tsx`, `EmpatementFormV2.tsx`
- Routes v2 : `/recettes/pizza/[id]`, `/recettes/cuisine/[id]`, etc.
- Legacy (`/pizzas/*`, `/kitchen/*`, `/cocktails/*`, `/recipes/*`) : ne plus modifier

### Libs importantes

| Fichier | Role |
|---|---|
| `src/lib/supabaseClient.ts` | Client Supabase cote navigateur |
| `src/lib/supabaseAdmin.ts` | Client Supabase cote serveur (service role) |
| `src/lib/ProfileContext.tsx` | `useProfile()` → role, isAdmin, isDirection, canWrite |
| `src/lib/EtablissementContext.tsx` | `useEtablissement()` → current, isGroupView |
| `src/lib/rbac.ts` | Routes access par role (admin, direction, cuisine) |
| `src/lib/offerPricing.ts` | Calcul prix (CpuByUnit, conversions unites) |
| `src/lib/pdfToText.ts` | Extraction texte PDF (pdfjs-dist) |
| `src/lib/invoices/importEngine.ts` | Import factures unifie |
| `src/hooks/useConventionLegale.ts` | Calculs RH (heures sup, alertes, export SILAE) |
| `src/components/NavBar.tsx` | Navigation avec EtablissementSelector |
| `src/components/RequireRole.tsx` | Guard `<RequireRole allowedRoles={["admin","direction"]}>` |

## Conventions importantes

### Unites canoniques (recettes v2)
- `g` (grammes), `cL` (centilitres), `pcs` (pieces)
- `normalizeUnit()` dans `IngredientListDnD.tsx`

### Pricing
- `CpuByUnit = { g?: number, ml?: number, pcs?: number }` (EUR/unite)
- Pipeline : offre fournisseur → `offerToCpu()` → `enrichCpuWithConversions()` (densite, poids piece)
- Fallbacks : purchase_price → cost_per_unit → cout recette liee
- `cost_per_unit` est une colonne **GENERATED** — ne jamais insert/update directement, utiliser `purchase_price` + `purchase_unit` + `purchase_unit_label`

### Marge
- DB : `margin_rate` (0-1). Lecture coeff : `1 / (1 - margin_rate)`
- Ex: margin_rate=0.70 → coeff=3.33

### Multi-etablissement
- `establishments` (ARRAY) sur kitchen_recipes, prep_recipes
- `establishment` (TEXT, 'both'/'bellomio'/'piccola') sur supplier_offers
- Toujours filtrer par `etab.id` via `useEtablissement()`

### photo_url
- `pizza_recipes.photo_url` ✓
- `kitchen_recipes.photo_url` ✓
- `prep_recipes.photo_url` ✓
- `cocktails.image_url` (PAS photo_url)
- `recipes` (pate) : pas de photo

### PDF generation pattern
```tsx
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
const el = MyPdfDocument({ data }) as unknown as React.ReactElement<DocumentProps>;
const buffer = await renderToBuffer(el);
return new NextResponse(new Uint8Array(buffer), {
  headers: { "Content-Type": "application/pdf" },
});
```

### Conventions legales (RH)
- Bello Mio : HCR IDCC 1979 (seuils 35h/39h/43h, HS 10%/20%/50%)
- Piccola Mia : RAPIDE IDCC 1501 (seuils 35h/39h/43h, HS 10%/20%/50%)

## Tables Supabase (principales)

### Recettes
`pizza_recipes`, `pizza_ingredients`, `kitchen_recipes`, `kitchen_recipe_lines`, `prep_recipes`, `prep_recipe_lines`, `cocktails`, `cocktail_ingredients`, `recipes`, `recipe_phases`, `recipe_ingredients`, `recipe_flours`

### Catalogue & Prix
`ingredients`, `supplier_offers`, `suppliers`, `supplier_invoices`, `supplier_invoice_lines`

### Commandes
`commande_sessions` (status: brouillon→en_attente→validee→recue), `commande_lignes`

### Evenements
`events`, `event_recipes`, `event_documents`

### RH & Planning
`employes`, `contrats`, `contrat_elements`, `postes`, `shifts`, `absences`, `compteurs_employe`, `signatures`

### 17 vues SQL (couts recettes)
`v_latest_offers`, `v_recipe_cost_*`, `v_recipe_lines_*`, `v_recipe_totals_v3`, etc.

## Import factures

9 fournisseurs : METRO, MAEL, VINOFLO, COZIGOU, CARNIATO, BAR SPIRITS, SUM, ARMOR, MASSE
- Parsers : `src/lib/invoices/{nom}.ts`
- Routes API : `src/app/api/invoices/{nom}/route.ts`
- Pages UI : `src/app/invoices/{nom}/page.tsx`
- Flux : FormData → pdfToText → parser → importEngine → Supabase

## Direction artistique (charte, 29/10/2026)

Référence : Base produits et Carte. Tokens et styles partagés dans `src/components/ui/charte.ts`
(BORD, MUTED, FAIBLE, ACCENT, BON, ATTENTION, MAUVAIS, INFO, CADRE, TH, TD, liseret, BTN, filtre,
pastille, h1, INTERTITRE, CHAMP). Toute nouvelle page les utilise ; ne pas redéfinir des couleurs locales.

- **Couleurs** : fond crème #f2ede4, cartes blanches, texte #1a1a1a. Les couleurs vives sont réservées
  aux **catégories** (CAT_COLORS, barres `styleBarreCategorie`) et aux **fournisseurs** (couleur de la fiche).
  Partout ailleurs, code neutre : sombre #1a1a1a (chiffre principal), BON #4a6741, ATTENTION #b7791f,
  MAUVAIS #b4443a, INFO #2563EB, terracotta #D4775A seulement pour l'action principale et le filtre actif.
- **Titres** : h1 Oswald 700 capitales, 28 bureau / 22 téléphone (`h1(bureau)`), sous-titre MUTED 13.
  Intertitres fins en capitales 11px espacées (`INTERTITRE`, `TH`). Titre de cadre : `Cadre` (analyse/Blocs).
- **Tuiles** : `Tuile` (`@/components/ui/Tuile`), fond fondu à la couleur de l'indicateur, chiffre Oswald ;
  cliquables quand elles filtrent (bordure sombre active). Quatre par ligne sur bureau, deux sur téléphone.
- **Cadres** : blanc, bord 1px BORD, rayon 14 (`CADRE`). Pas d'ombre, pas de bord 1,5 ou 2px, pas de fond coloré :
  un état se montre par un liseré 6px à gauche (`boxShadow: inset 6px 0 0 couleur`) et une pastille.
- **Tableaux** : en-tête fin capitales sur fond légèrement teinté #faf7f1 (`TH`), cellules `TD`, première cellule = liseré 6px (`liseret(couleur)`)
  à la couleur de la catégorie ou de l'état, survol #f7f3ec, clic sur la ligne. Téléphone : `TableauMobile`.
- **Barres de catégorie** : `styleBarreCategorie` (dégradé plein, titre blanc Oswald, pastille blanche, chevron) ;
  le contenu s'accroche dessous dans un cadre aux coins du bas arrondis.
- **Pastilles** : pleines, 11px gras, rayon 8, fond teinté 12 % + texte couleur (`pastille(couleur)`) ;
  blanches sur une barre (`stylePastilleBarre`). Seulement pour les exceptions et les états.
- **Boutons** : pilules (`BTN`, rayon 20, bord BORD), action principale terracotta pleine, validation BON pleine,
  danger texte MAUVAIS. Filtres : `filtre(actif)` (bord terracotta, fond #f5e9e2 quand actif).
- **Champs** : `CHAMP` (36px, rayon 10, bord 1px) ; recherche en pilule (rayon 20).
- **Volets** : `VoletDroit` à droite sur bureau, feuille plein écran sur téléphone. Modals : rayon 16.
- **États vides** : `EtatVide` (icône ronde, titre, phrase, action). Chargement : texte MUTED centré.
- **Responsive** : `useBureau()` ; page max-width 900 (1100 pour l'analyse), padding 18/28 bureau, 12/14 téléphone.
- Listes et catégories toujours en ordre alphabétique (sauf classements explicites : top 10, par montant).
- Couleurs des catégories de la caisse : `src/lib/categoryColors.ts` (palette de la Carte), une seule source.
- Pas d'emoji, pas de dégradés hors barres de catégorie, pas de couleur par page.

## Patterns UI (rappels)

- Écrans de réglages : une page de cadres (un sujet par cadre, libellé et aide à gauche, champs à droite, « Enregistrer » par cadre grisé tant que rien n'a changé, pastille « Non enregistré », « Mise à jour le…, par… »), pas un long volet à un seul bouton. Modèle : `/reservations/reglages` (`CadreReglage`, `Ligne`) ; libellé et champs côte à côte à partir de 1100 px seulement (`useLarge`), empilés sur téléphone et iPad. Une page qui a des changements non enregistrés pose une garde (`src/lib/sortieGardee.ts`, `poserGarde`) ; toute navigation par `router.push` hors d'un lien (menus, recherche, notifications, établissement, déconnexion) appelle `peutSortir()` avant de partir
- Pages : `"use client"`, inline CSS
- Guard : `<RequireRole permission="…">` ou `allowedRoles`
- Listes : clic sur la ligne → volet ou `router.push`
- Modals : overlay fixed + div centrée, border-radius 16, box-shadow

## StepperInput component
```tsx
<StepperInput value={qty} onChange={setQty} step={0.5} min={0} placeholder="0" />
```
Props : `{ value: number | "", onChange: (v: number | "") => void, step?, min?, max?, placeholder?, disabled? }`
