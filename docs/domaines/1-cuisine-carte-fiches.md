# Cuisine : carte, fiches techniques, production, HACCP

État vérifié dans le code le 23/12/2026 (branche `claude/passation`). La base n'a pas été consultée.

## En une phrase

Tout ce qui décrit ce que l'on cuisine : les fiches techniques (ingrédients, poids, coûts, allergènes), la Carte vue par la salle, l'écran Produire, les empâtements et la fabrication de la pâte par lot, et les relevés HACCP.

## Pages

| Adresse | À quoi elle sert | Accès vérifié |
|---|---|---|
| `/carte` | Carte du service : touches de caisse Popina (prix, coût, food cost) et plats publiés, volet de lecture avec allergènes | permission `operations.recettes` ; la vue Articles est masquée sans accès aux montants |
| `/fiches-techniques` | Atelier de la cuisine : toutes les fiches, préparations et brouillons, création, bouton « Recalculer les coûts » | `operations.recettes` |
| `/fiche/new`, `/fiche/[id]` | Formulaire unique d'une fiche (`FicheWizard`) | `operations.edit_recettes` |
| `/produire` | Préparations étoilées en grosses tuiles, mode production (tablette). Rien n'est enregistré | `operations.recettes` |
| `/empatements` | Pâtons et focaccia au quotidien, étiquettes de la veille, fournée | `operations.recettes` |
| `/recettes/empatement/[id]` | Fiche d'empâtement (`EmpatementFormV2`), mode production et onglet Fournée | pas de garde dans la page ; garde de route `/recettes` |
| `/recettes/vin/[id]` | Fiche vin (`WineFormV2`) ; relève du domaine Cave | idem |
| `/haccp` et `/haccp/<module>` | Relevés : températures, nettoyage, traçabilité, réception, température produit, checklist, huiles, production, documents, étiquettes | `/haccp` : responsables (`MANAGERS` dans `src/lib/rbac.ts`) |
| `/haccp/admin/*` | Réglages HACCP : équipements, produits, sondes, tâches de nettoyage | `group_admin` |
| `/recettes`, `/catalogue`, `/catalogue/fiches` | Anciennes adresses : renvoient vers `/fiches-techniques` | redirection |
| `/recettes/cuisine/[id]`, `/recettes/pizza/[id]`, `/recettes/cocktail/[id]` | Anciens écrans fermés le 23/12/2026 : renvoient vers `/fiche/[id]` | redirection |
| `/pizzas/*`, `/kitchen/*`, `/cocktails/*`, `/recipes/*`, `/prep` | Anciens écrans : simples redirections vers `/recettes` (donc `/fiches-techniques`) | redirection |
| `/prep/[id]` | Ancien écran encore présent (935 lignes), lit `prep_recipes`, ancien calcul d'allergènes. Aucun lien n'y mène dans le code | ancien, voir « À vérifier » |

## Routes serveur

| Route | Rôle |
|---|---|
| `/api/carte` | Données de la Carte : touches Popina, fiches, catégories, vins, empâtements, coûts et allergènes calculés (règle `allergenesFiche`) |
| `/api/fiches/allergenes` | Allergènes d'une liste d'ingrédients pour le formulaire (même règle que la Carte), lecture seule |
| `/api/fiches/recalcul` | GET : aperçu de ce qui changerait. POST : applique. Réservé aux responsables (`montantsAutorises`) |
| `/api/recettes/pdf` | Fiche technique imprimable (tous les boutons « Imprimer »). Sans coûts, fournisseurs ni allergènes |
| `/api/recettes/sous-fiches` | Recette des préparations maison utilisées comme ingrédient (trois niveaux), sans prix |
| `/api/recettes/[id]/sell-price` | Modifie le prix de vente d'une fiche. Aucun appel trouvé dans le code |
| `/api/pate/lots`, `/api/pate/lots/[id]` | Lots de pâte : lancer, étapes, températures, clôture, annulation |
| `/api/empatements/etiquettes` | PDF des étiquettes de mise en place de la veille |
| `/api/popina-catalogue` (+ `/recipes`, `/doses`, `/sync`) | Touches Popina : lien vers une fiche ou un produit, doses, synchronisation du catalogue de caisse |
| `/api/catalogue/publish`, `/api/catalogue/fiches` (+ `/update`, `/pairings`, `/pdf`) | Ancien « catalogue salle » : appelé seulement par des composants qui ne sont plus affichés |
| `/api/kitchen/pdf`, `/api/kitchen/pdf-salle`, `/api/pizzas/pdf`, `/api/cocktails/pdf` | Anciens PDF : appelés seulement par les anciens formulaires, ou par personne |
| `/api/recipes/pdf` | PDF de la fiche d'empâtement (appelé par `EmpatementFormV2`) |

Le HACCP n'a aucune route serveur : les pages écrivent directement depuis le navigateur (`src/lib/haccp.ts`).

## Tables et fonctions de la base

| Nom | Rôle | Lue / écrite par |
|---|---|---|
| `kitchen_recipes` | Toutes les fiches (plats, pizze, cocktails, préparations). Poids `yield_grams`, poids cuit `cooked_weight_g`, coûts, statut (`brouillon`, `validee`, `publiee`), `output_ingredient_id` (préparation utilisée comme ingrédient), colonnes `pesee_*` | écrite par `FicheWizard` depuis le navigateur et par le recalcul (coûts seulement) ; lue partout |
| `kitchen_recipe_lines` | Lignes d'ingrédients d'une fiche | `FicheWizard` (supprime puis réinsère à chaque enregistrement) |
| `kitchen_recipes_corbeille` | Copie de toute fiche supprimée, avec ses lignes | remplie par le déclencheur `trg_kitchen_recipes_corbeille` (fonction `kitchen_recipes_vers_corbeille`) ; lisible par le serveur seulement |
| `categories` | Catégories de fiches : `slug`, `nom`, `couleur`, `famille_id`, `sous_categories` | lue par `/api/carte` et le référentiel ; créée à la volée par le formulaire |
| `ingredients` | Produits de la Base : `allergens`, prix d'achat, `source = 'recette_maison'` pour les préparations | lue ; le recalcul écrit `purchase_price` des recettes maison |
| `v_latest_offers`, `supplier_offers`, `suppliers` | Prix d'achat du jour | lues (domaine Achats) |
| `popina_products`, `popina_dose_map` | Touches de caisse, lien fiche ou produit, doses | `/api/popina-catalogue/*`, `/api/carte` |
| `recipes`, `recipe_ingredients`, `recipe_flours` | Empâtements (pourcentages, farines, `tb_manuelle`, `etapes_fournee`) | `EmpatementFormV2`, `Empatements`, routes pâte |
| `pate_lots`, `pate_lot_etapes` | Fabrication par lot, recette figée dans `recette_figee` | `/api/pate/lots*` |
| `haccp_equipments`, `haccp_products`, `haccp_cleaning_tasks`, `haccp_probe_mappings`, `haccp_readings` | Réglages et relevés HACCP | pages `/haccp/*` depuis le navigateur |
| `wines`, `recipe_pairings` | Vins et accords (domaine Cave) | lues par `/api/carte` |
| `catalogue_fiches` + dossier de fichiers `catalogue-fiches` | Ancien catalogue salle (PDF publiés) | `/api/catalogue/publish` seulement |
| dossier de fichiers `recipe-images` | Photos des fiches | formulaires |
| `prep_recipes`, `prep_recipe_lines` | Ancien module préparations | anciens écrans et `PageProduits` seulement |

Les tables `pizza_recipes`, `pizza_ingredients`, `cocktails`, `cocktail_ingredients` n'existent plus : données migrées vers `kitchen_recipes` puis tables supprimées (migrations `20260721100000`, `20260721200000`, `20260721300000`).

## Tâches automatiques

- Aucune tâche planifiée de `vercel.json` n'appartient à ce domaine. `/api/cron/popina-sync` et `/api/cron/stock-sync` (domaines Ventes et Stock) lisent les touches et les fiches.
- La purge nocturne des brouillons (tâches `purge_pizza_drafts_daily` et `purge_kitchen_drafts_daily`, côté base) a été arrêtée le 10/12/2026 (migration `20261210100000_arret_purge_brouillons.sql`).
- L'en-tête de `src/lib/fiche/recalculServeur.ts` parle d'une « tâche de nuit (26/11/2026) » pour le recalcul des coûts : aucune tâche de ce genre n'existe dans le dépôt. Le recalcul ne part que du bouton.

## Fichiers clés

Règles (bibliothèques) :
- `src/lib/fiche/poids.ts` : quel poids garder à l'enregistrement (`poidsAEnregistrer`), coût au kilo.
- `src/lib/fiche/recalcul.ts`, `src/lib/fiche/recalculServeur.ts` : recalcul des coûts ; `COLONNES_RECALCUL` liste ce qu'il a le droit d'écrire.
- `src/lib/fiche/pesee.ts` : pesée après cuisson (rendement accepté de 5 % à 300 %), avant et après.
- `src/lib/fiche/allergenesFiche.ts` : la règle des allergènes ; `src/lib/allergens.ts` : les 14 allergènes et l'ancien calcul (`mergeAllergens`).
- `src/lib/fiche/mercuriale.ts` (prix des ingrédients), `modeVente.ts` (restaurant, traiteur, les deux, préparation), `tva.ts`.
- `src/lib/ficheTechnique.ts`, `src/lib/ficheTechniquePdf.tsx` : fiche imprimable, couleurs des catégories et des familles de préparations.
- `src/lib/sousFiches.ts`, `src/lib/sousFichesServeur.ts` : préparations dans les préparations.
- `src/lib/referentielFiche.ts` : données communes du formulaire, gardées en mémoire.
- `src/lib/styleCategories.ts`, `src/lib/categoryColors.ts` : trame et couleurs des catégories.
- `src/lib/pateEngine.ts`, `src/lib/pate/fournee.ts`, `src/lib/pate/acces.ts`, `src/lib/pate/lotsServeur.ts` ; décisions dans `docs/module-pate.md`.
- `src/lib/haccp.ts` ; `src/lib/popinaCatalogueSync.ts`.

Composants :
- `src/components/fiche/FicheWizard.tsx` (le formulaire), `PeseeCuisson.tsx`, `ProduireFiche.tsx`, `ficheTypes.ts` (calculs de coût, `PATON_BASE`).
- `src/components/carte/Carte.tsx`, `VueFiches.tsx`, `ProduireListe.tsx`, `RecalculCouts.tsx`, `BlocAllergenes.tsx`, `useDonneesCarte.ts`.
- `src/components/empatements/Empatements.tsx`, `src/components/pate/Fournee.tsx`, `src/components/v2/EmpatementFormV2.tsx`.
- `src/components/haccp/FormBlocks.tsx`.
- Plus affichés nulle part : `src/components/v2/CuisineFormV2.tsx`, `PizzaFormV2.tsx`, `CocktailFormV2.tsx`, `src/components/production/CatalogueSalleTab.tsx`, `ArticlesTab.tsx`.

Tests (`src/lib/__tests__/`) : `poidsFiche`, `recalculFiche`, `pesee`, `allergenesFiche`, `coutLigneFiche`, `tvaFiche`, `ficheTechnique`, `referentielFiche`, `creerFiches`, `styleCategories`, `sousCategories`, `pateEngine`, `pateFournee`, `popinaCatalogueSync`, `quizCarte`.

## Décisions prises et pourquoi

- 21-22/07/2026 : une seule table de fiches, `kitchen_recipes`. Pizze et cocktails y ont été migrés, les anciennes tables supprimées.
- 09/10/2026 : une seule page Carte pour les touches Popina, les fiches et les préparations ; la fiche s'ouvre dans un volet à droite.
- 29/10/2026 : palette des catégories de caisse unifiée (`src/lib/categoryColors.ts`).
- 02/11/2026 : module pâte par lot ; lancer et clôturer un lot réservé aux pizzaiolos formés et aux responsables (`docs/module-pate.md`).
- 04/11/2026 : les montants des recettes sont réservés aux administrateurs et aux managers.
- 12/11/2026 : le quiz ne pose plus de questions de prix ; jamais « quel plat proposer à un allergique » (une fiche incomplète enseignerait qu'un plat est sûr).
- 25/11/2026 : « Recalculer les coûts » en masse, avec aperçu avant d'appliquer ; mode de vente par fiche ; nouveau modèle de fiche imprimable sans coûts ni allergènes.
- 09/12/2026 : préparations rangées par famille (colonne `sous_categorie`) ; la recette d'une préparation maison s'affiche sous sa ligne.
- 10/12/2026 : plus aucune suppression automatique de fiche. Raison : 19 fiches créées comme brouillons par défaut ont été supprimées par la purge de nuit, puis restaurées depuis la corbeille.
- 13/12/2026 : `/carte` montre les plats publiés (service), `/fiches-techniques` est l'atelier. Couleurs des catégories de fiches en palette Pantone, validées par le gérant ; la table `categories` fait foi.
- 15/12/2026 : Produire ne montre que les préparations étoilées ; une couleur par famille.
- 22/12/2026 : le dossier `catalogue-fiches` devient privé (les PDF contenaient coût de revient et marge). Retour arrière prévu dans `supabase/retour-arriere/`.
- 23/12/2026 : les poids ne sont jamais écrasés par un calcul. Le gérant a réfléchi ses poids, et la perte est déjà en grande partie dans les quantités. Le recalcul n'écrit que `total_cost`, `cost_per_portion`, `cost_per_kg`, `margin_rate`. À l'enregistrement : un poids différent de la somme des ingrédients (à 2 g près) est gardé ; s'il suivait la somme et que les ingrédients ont changé, l'appli demande lequel prendre.
- 23/12/2026 : pesée après cuisson facultative. Elle montre poids et coût au kilo avant et après ; rien ne change sans « Retenir cette pesée » puis enregistrement. La branche `claude/pesee-cuisson` (mention du poids non pesé, liste « À peser ») n'a pas été fusionnée.
- 23/12/2026 : allergènes. Jamais « aucun » tant que la fiche est incomplète : on affiche « Allergènes à vérifier avec la cuisine ». Un produit sans allergènes renseignés n'est pas « sans allergène » ; seule une liste enregistrée, même vide, vaut vérification. Toutes les sous-préparations sont suivies. Une pizza porte toujours le gluten (la pâte n'est pas une ligne).
- 23/12/2026 : corbeille des fiches décrite dans le dépôt (elle existait déjà en base).
- Règle du gérant : lui seul enregistre des allergènes en base. Le code de ce domaine ne fait que les lire.
- Deux fiches « Crème parmesan » existent, dont une vide : laissées telles quelles à la demande du gérant. Le test `allergenesFiche.test.ts` reprend ce cas (la fiche vide rend la fiche incomplète).

Les commentaires du code datent pesée, allergènes et anciens écrans du 24/12/2026 ; les commits sont du 23/12 (heure universelle).

## Pièges à éviter

- Ne jamais écrire `yield_grams`, `cooked_weight_g` ni une quantité de ligne depuis un script ou un calcul. Le test `poidsFiche.test.ts` vérifie `COLONNES_RECALCUL`.
- `ingredients.cost_per_unit` est une colonne calculée par la base : écrire `purchase_price`, `purchase_unit`, `purchase_unit_label`. Le recalcul respecte cette règle.
- `CLAUDE.md` dit de « toujours modifier les composants v2 » : ce n'est plus vrai. Le formulaire est `FicheWizard` ; `CuisineFormV2`, `PizzaFormV2` et `CocktailFormV2` ne sont plus importés par aucune page. Seuls `EmpatementFormV2` et `WineFormV2` servent encore.
- Suppression d'une fiche : ne jamais effacer les lignes avant la fiche. La corbeille copie les lignes au moment où la fiche part, puis la base les efface seule (clé `on delete cascade`, vérifiée en base le 25/12/2026). Jusqu'au 25/12/2026 `FicheWizard` effaçait les lignes d'abord : 15 des 53 fiches de la corbeille n'ont aucune ligne (certaines étaient peut-être déjà vides). Corrigé sur la branche `claude/epic-franklin-8pftcs`, pas encore fusionné. Aucun écran de restauration : elle se fait à la main dans la base.
- Enregistrement d'une fiche : les lignes sont supprimées puis réinsérées, sans transaction. Une coupure entre les deux laisse une fiche sans lignes.
- Colonnes `pesee_*` : la migration `20261224100000_pesee_facultative.sql` porte la mention « à n'appliquer qu'avec l'accord du gérant ». Si elle n'est pas en base, retenir une pesée fait échouer l'enregistrement de la fiche.
- L'ancien calcul d'allergènes (sans la notion « incomplet ») existe encore dans : `/api/quiz` (son propre calcul, une seule sous-fiche suivie), `/api/catalogue/fiches` et son PDF, `/api/catalogue/publish`, `/api/kitchen/pdf`, `/api/kitchen/pdf-salle`, `/api/pizzas/pdf`, `/prep/[id]`, et les anciens formulaires. Seul le quiz est encore utilisé par l'équipe ; les autres ne sont plus reliés à un écran. La fiche imprimable actuelle n'affiche aucun allergène.
- Lectures plafonnées : `/api/fiches/allergenes` lit au plus 5 000 lignes de fiches, `/api/quiz` aussi. La Carte lit par pages sans plafond.
- Couleurs : trois endroits, pas un seul. Catégories de caisse dans `src/lib/categoryColors.ts` ; catégories de fiches dans la table `categories` (copie de secours `COULEURS_CATEGORIE` dans `src/lib/ficheTechnique.ts`) ; familles de préparations dans `src/lib/ficheTechnique.ts`. Changer une couleur en base sans changer la copie de secours crée un écart quand la palette n'est pas chargée.
- Les fichiers du dossier `catalogue-fiches` ne s'ouvrent plus par lien public : il faut une connexion.
- Référentiel de la fiche : gardé en mémoire deux minutes. Après une écriture, appeler `invaliderReferentielFiche`.
- Les tables HACCP n'ont aucun fichier de migration dans `supabase/migrations` : leur structure n'est pas décrite dans le dépôt.
- Le commentaire d'en-tête de `RecalculCouts.tsx` dit encore « poids et coût au kilo enregistrés au passage » : le poids n'est plus écrit.
- Synchronisation Popina : refusée si elle devait désactiver trop de touches reliées (garde-fou de `popinaCatalogueSync.ts`), car Popina change parfois tous ses identifiants.

## Liens avec les autres domaines

- Achats et Base produits : prix (`v_latest_offers`, `supplier_offers`), allergènes et conversions des `ingredients`. Une préparation maison est aussi un produit (`source = 'recette_maison'`).
- Ventes et Pilotage : `/api/carte` reprend les règles de coût de la rentabilité des plats (`/api/ventes/marges`) ; les touches `popina_products` relient ventes et fiches.
- Stock et inventaire : `/api/cron/stock-sync` déduit les ventes d'après les fiches.
- Cave : vins et accords affichés dans la Carte ; `/recettes/vin/[id]`.
- Équipe : quiz de la carte (`src/lib/quizCarte.ts`, `/api/quiz`), droit « Formé à la pâte » (`employes.pate_autorise`), tablette (jeton `x-employe-tablette`).
- Paramètres : entrées du catalogue `src/lib/parametres.ts` (Carte, recalcul, empâtements, HACCP).
- Recherche globale (`src/components/layout/GlobalSearch.tsx`) : une fiche ouvre `/fiche/[id]`.

## À vérifier

- Les colonnes `pesee_*` et la migration de rangement des droits (`20261223220000`) sont-elles appliquées en production ? Les fichiers se contredisent (« préparée, non appliquée » dans l'un, « déjà appliqués en base » dans un message de fusion).
- `/prep/[id]` : la table `prep_recipes` existe-t-elle encore en base ? L'écran peut-il être retiré ?
- Routes sans appelant trouvé : `/api/recettes/[id]/sell-price`, `/api/kitchen/pdf-salle`, `/api/pizzas/pdf`. À retirer ou à garder ?
- La « tâche de nuit » du recalcul des coûts : jamais créée, ou retirée ? Aucune trace dans le dépôt.
- HACCP : état réel d'utilisation inconnu. `AUDIT.md` note « HACCP laissé en l'état (décision produit en attente) » ; dernier vrai travail en juin 2026. Les sondes (`haccp_probe_mappings`) attendent une intégration non trouvée dans le code.
- Module pâte, phases 2.5 à 4 (bacs, prévision, journal du four) : décrites dans `docs/module-pate.md`, pas trouvées dans le code.
- Le quiz doit-il passer à la règle `allergenesFiche` ? Aujourd'hui il ne pose que des questions sur des allergènes présents, ce qui limite le risque.
- La règle « seul le gérant enregistre des allergènes » n'est pas contrôlée par le code : la Base produits (autre domaine) permet la saisie selon les droits.
- Les deux fiches « Crème parmesan » : connu par la demande du gérant et par le test, non vérifié en base.

## Vérifié dans la vraie base le 23/12/2026 (lecture seule, à la passation)

- Les quatre colonnes `pesee_*` existent ; aucune pesée n'est saisie.
- `kitchen_recipes_corbeille` existe et les visiteurs n'y ont aucun droit : le rangement des droits (`20261223220000`) est bien appliqué.
- `prep_recipes` existe encore ; `pizza_recipes` et `cocktails` n'existent plus.
- Les deux tâches de purge des brouillons existent côté base et sont désactivées.
