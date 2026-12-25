# Produits, fournisseurs et factures d'achat

## En une phrase

Tout ce qu'on achète : la Base produits (une fiche par produit et par restaurant), les fournisseurs et leurs prix (les « offres »), et les factures d'achat qui créent les fiches et mettent les prix à jour, à la main ou automatiquement depuis Pennylane.

## Pages

| Adresse | À quoi elle sert | Qui y a accès (vérifié dans le code) |
|---|---|---|
| `/ingredients` | Base produits : liste A → Z ou par catégorie, tuiles (à contrôler, nouveaux produits, doublons, à commander, personnel), fiche dans un volet, import/export Excel, récupération de produits supprimés | Permission `achats.inventaire` ; managers et direction dans `src/lib/rbac.ts` |
| `/ingredients/[id]` | N'existe plus comme page : renvoie vers `/ingredients?edit=<id>` (ancienne page retirée le 24/11/2026) | Comme `/ingredients` |
| `/ingredients/doublons` | Doublons probables : pour chaque paire, « Fusionner » ou « Pas un doublon », puis une seule validation | Permission `achats.inventaire` |
| `/fournisseurs` | Liste des fournisseurs, fiche dépliée (contacts, franco, jours de livraison, portail de commande), duplication vers l'autre restaurant | Administrateur, manager, équipier (montants masqués pour l'équipe) |
| `/fournisseurs/[id]` | Fiche d'un fournisseur sur une page à part | Pas de garde dans la page elle-même (voir « À vérifier ») |
| `/invoices` | Import de factures : dépôt d'un PDF ou d'une photo, reconnaissance du fournisseur et du restaurant, compte rendu de ce qui a changé, journal de la récupération automatique et bouton « Récupérer maintenant » | Administrateur du groupe seulement |
| `/achats` | Suivi des achats : montants par fournisseur et par catégorie, comparaison avec le chiffre Pennylane | Page : administrateur du groupe ; `rbac.ts` dit managers (incohérence, voir « À vérifier ») |
| `/achats/en-attente` | Lignes en attente : lignes de facture sans fiche (6 mois), baisses de prix à valider, factures manquantes du contrôle du lundi. Actions : créer la fiche, rattacher, ignorer, relancer le rapprochement | Administrateur et manager |
| `/variations-prix` | Offres dont le prix a changé sur une période, alertes à partir de 5 % | Permission `achats.view` |
| `/mercuriale` | Ancienne adresse : renvoie vers `/ingredients` (retirée du menu le 29/10/2026) | - |
| `/epicerie` | Produits d'épicerie de Piccola Mia (prix d'achat, rayons) | Administrateur du groupe seulement |

## Routes serveur

| Route | Rôle |
|---|---|
| `/api/invoices/<fournisseur>` | Import d'une facture PDF avec l'analyseur du fournisseur (17 routes : armor, barspirits, billard, carniato, cozigou, elien, hardy, lmdw, mael, masse, metro, ouestboissons, pomona, sdpf, snak, sum, vinoflo). Mode aperçu puis validation |
| `/api/invoices/detect` | Lit le PDF et devine le fournisseur et le restaurant |
| `/api/invoices/scan` | Lecture par l'IA (Gemini) d'une photo ou d'un PDF scanné, pour un fournisseur sans analyseur |
| `/api/factures/en-attente` | Liste des lignes de facture sans fiche, par fournisseur |
| `/api/factures/rapprocher` | Rejoue le rapprochement sur les lignes déjà en base, ou crée la fiche d'une ligne |
| `/api/factures/alias` | Références fournisseur supplémentaires d'une fiche (lire, créer, retirer) |
| `/api/factures/ignorer` | Références abandonnées : sortent des lignes en attente, ne créent jamais de fiche |
| `/api/factures/prix-a-valider` | Liste des baisses de prix en attente ; accepter (le prix est appliqué) ou refuser |
| `/api/factures/pdf` | **Hors de ce domaine** : PDF d'une facture client (tables `factures`, `facture_lignes`, appelée par `/clients/factures/[id]`) |
| `/api/ingredients/export` et `/import` | Classeur Excel de la Base produits, qui se réimporte tel quel (aperçu puis validation) |
| `/api/ingredients/merge` | Fusion de deux fiches (prix, lignes de recettes, mouvements réaffectés, puis suppression) |
| `/api/ingredients/recuperer` | Produits vus sur des factures mais absents de la base, et produits désactivés à remettre en service |
| `/api/ingredients/bulk-pack` | Pose le conditionnement sur toutes les offres d'un fournisseur qui n'en ont pas (aucun écran ne l'appelle) |
| `/api/fournisseurs/portal` | Identifiants du portail de commande d'un fournisseur, servis aux administrateurs et managers seulement |
| `/api/mercuriale/pdf` | PDF de la mercuriale ; appelée par l'écran des commandes |
| `/api/parsers/analyze` | Ancien analyseur générique (`src/lib/parsers`) ; aucun écran ne l'appelle |

En résumé, `src/app/api/factures` concerne les **factures d'achat** pour cinq routes sur six ; seule `pdf` sert les factures clients.

## Tables et fonctions de la base

| Nom | Rôle | Lue / écrite par |
|---|---|---|
| `ingredients` | Fiches produit (catégorie, usage cuisine/épicerie, `is_active`, `establishments`, `tva_achat`, statut « à contrôler ») | Base produits, moteur d'import, import Excel |
| `supplier_offers` | Prix d'un produit chez un fournisseur (une seule offre active par produit et par fournisseur, dates `valid_from` / `valid_to`) | Moteur d'import, fiche produit, `prix-a-valider`, import Excel |
| `v_latest_offers` | Vue : dernière offre de chaque produit | Fournisseurs, Épicerie, recettes |
| `supplier_offers_a_valider` | Baisses de prix de plus de 20 % mises en attente | Moteur d'import (écrit), `prix-a-valider` |
| `suppliers`, `supplier_contacts` | Fournisseurs et leurs contacts | Pages Fournisseurs |
| `supplier_portal_credentials` | Identifiants de portail, lisibles par le serveur seulement | `/api/fournisseurs/portal` |
| `supplier_invoices`, `supplier_invoice_lines` | Factures d'achat et leurs lignes (le détail lu est gardé dans `parsed_json`) | Moteur d'import, Suivi des achats, rapprochement |
| `ingredient_supplier_refs` | Références multiples d'une fiche chez un fournisseur (alias) | Rapprochement, `/api/factures/alias` |
| `supplier_refs_ignorees` | Références ignorées | `/api/factures/ignorer`, moteur d'import |
| `auto_import_factures` | Journal de la récupération automatique, une ligne par facture Pennylane | `autoImport.ts`, page `/invoices` |
| `controle_factures_manquantes` | Résultat du contrôle du lundi, remplacé à chaque passage | Tâche `factures-manquantes`, `/achats/en-attente` |
| `doublons_ecartes` | Paires marquées « pas un doublon », partagées entre appareils | `src/lib/doublonsEcartes.ts` |
| `ingredient_zones`, `storage_zones` | Emplacements de stockage par restaurant | Fiche produit (domaine Stock) |
| `charges_detail` | Chiffre d'achats venu de Pennylane | `/achats` (lecture) |
| Fonction `copier_produit_vers` | Crée la copie d'une fiche pour l'autre restaurant | Moteur d'import, fiche produit |
| Fonctions `sous_categories_produits`, `set_zone_stockage` | Sous-catégories et zone de stockage | Fiche produit |

## Tâches automatiques

- **`/api/cron/factures-auto`, tous les jours à 6 h 40 (heure UTC de Vercel)** : relit les factures Pennylane des 30 derniers jours pour chaque restaurant (Bello Mio et Piccola Mia ont chacun leur dossier). Fournisseur de la Base produits : le fichier est téléchargé, lu par l'analyseur du fournisseur ou par l'IA, puis importé. Autre fournisseur (énergie, loyers) : rien. Aussi lancée par le bouton « Récupérer maintenant » de `/invoices`. Options de rattrapage dans l'adresse (`days`, `liste=1` qui n'écrit rien, `creer=0`, `prix=0` ou `manquantes`, `fournisseurs`, `numeros`, `limit`).
- **`/api/cron/factures-manquantes`, le lundi à 8 h UTC** : liste les factures Pennylane des 30 derniers jours absentes de l'appli (comparées par numéro), sans rien importer. Résultat affiché dans Lignes en attente.
- **`/api/cron/gemini-check`** : outil de diagnostic de la clé Gemini, lancé à la main ; il n'est pas programmé dans `vercel.json`.
- **Script Google `apps-script/factures-drive`** (hors Vercel, publié avec clasp) : c'est lui qui prend les factures reçues par mail, les lit, les range dans le Drive, d'où Pennylane les récupère. Ce qui est douteux va dans le dossier « À vérifier ». Il a sa propre alerte du lundi. La chaîne complète est donc : mail → Drive → Pennylane → `factures-auto` → appli. L'appli ne lit pas le Drive elle-même.

## Fichiers clés (bibliothèques de règles, composants principaux, tests)

- `src/lib/invoices/importEngine.ts` : le moteur d'import (`runImport`), commun à tous les fournisseurs. Crée les fiches, écrit les offres, applique toutes les règles de prix.
- `src/lib/invoices/rapprochement.ts` : relie une ligne de facture à une fiche (référence, puis nom exact, nom normalisé, préfixe, nom sans poids) ; table de correspondance des noms de fournisseurs.
- `src/lib/invoices/autoImport.ts` : récupération depuis Pennylane ; `registry.ts` : liste des analyseurs ; `invoiceDetector.ts` : mots-clés qui reconnaissent fournisseur et restaurant.
- Analyseurs par fournisseur : 18 fichiers dans `src/lib/invoices/` (voir la liste dans les décisions). `vinofloCommande.ts`, `consignesScan.ts` (consignes de lecture pour l'IA), `geminiVisionParser.ts`, `categoryDetector.ts`, `allergenDetector.ts`, `utils.ts`.
- Prix : `src/lib/offerPricing.ts` (`offerToCpu`, `enrichCpuWithConversions`), `src/lib/offers.ts`, `src/lib/offerClosing.ts` (fermeture des offres), `src/lib/priceAlerts.ts`.
- Base produits : `src/components/produits/PageProduits.tsx` (données et fiche), `BaseProduits.tsx` (affichage), `Doublons.tsx`, `BlocStock.tsx`, `VoletProduitHote.tsx` avec `src/lib/voletProduit.ts`.
- `src/lib/produitsActifs.ts` (actif / inactif), `src/lib/produits/aControler.ts` (ce qu'il faut vérifier sur une fiche), `src/lib/duplicateDetection.ts`, `src/lib/doublonsEcartes.ts`.
- Excel : `src/lib/ingredientsSheet.ts` (colonnes, ne pas renommer les en-têtes) et `src/lib/ingredientsImport.ts`.
- TVA : `src/lib/tvaAchat.ts` (taux d'achat de la fiche), `src/lib/tva.ts` (HT ↔ TTC).
- Divers : `src/lib/achats/personnel.ts` et `probablePersonnel.ts` (repas du personnel), `src/lib/metro/rayons.ts` (rayons du magasin Metro), `src/lib/pdfToText.ts`, `src/lib/ocrVision.ts`, `src/lib/pendingInvoiceFile.ts`.
- Composants : `src/components/invoices/ChangementsImport.tsx` (compte rendu d'import), `src/components/achats/VariationsPrix.tsx`, `PriceAlertsPanel.tsx`, `DuplicatePanel.tsx`, `TuileProduit.tsx`, `RecoverProductsModal.tsx`, `ImportExportModal.tsx`.
- Tests (`src/lib/__tests__`) : `aControler`, `consignesScan`, `carniatoEFacture`, `ouestBoissons`, `exerciceTvaFuts`, `tvaAchat`, `tvaFiche`, `personnel`, `rayonsMetro`, `sousCategories`. Le script Drive a ses propres tests dans `apps-script/factures-drive/tests`. Le moteur d'import et le rapprochement n'ont pas de test.

## Décisions prises et pourquoi (liste datée quand la date est connue)

- **Prix calculé, jamais saisi** : `cost_per_unit` est une colonne générée. On écrit `purchase_price`, `purchase_unit`, `purchase_unit_label` (règle de `CLAUDE.md`).
- **Chaîne de prix** (`DECISIONS.md`) : offre → `offerToCpu` → `enrichCpuWithConversions` (densité, poids de la pièce). Sans offre : prix d'achat de la fiche, puis ancien `cost_per_unit`.
- **23/09/2026, baisses de prix** : une baisse de **plus de 20 %** (même fournisseur, même unité) n'est pas appliquée, elle est mise « à valider » (demande de Pierre : une promotion ne doit pas remplacer le prix habituel). Elle se valide à deux endroits : l'encart de `/achats/en-attente` et, depuis le 09/12/2026, les boutons Accepter / Refuser du compte rendu d'import (`ChangementsImport.tsx`), tous deux par `/api/factures/prix-a-valider`. Attention : une baisse de 20 % ou moins s'applique toute seule.
- **25/12/2026, baisses de prix** : Paul garde le seuil de 20 %. Chiffres du jour dans la vraie base : 100 baisses en attente, 14 décidées depuis octobre ; tout faire valider aurait ajouté de 16 à 85 lignes par mois.
- **25/12/2026, allergènes** : une fiche créée (import de facture, récupération de produits, ajout à la main) n'enregistre plus d'allergènes devinés d'après le nom. Une liste enregistrée vaut « vérifié » pour le calcul des fiches techniques (`src/lib/fiche/allergenesFiche.ts`) ; les allergènes devinés y restent proposés « à vérifier ».
- **09/12/2026, fûts** : un fût Cozigou facturé au litre était lu à 4,01 € la pièce au lieu de 120,27 € le fût. L'analyseur compte maintenant en fûts ; même règle pour Ouest Boissons (21/12/2026).
- **23/09/2026, règles du moteur** : une facture plus ancienne que le prix actif ne le remplace pas ; un avoir ou une ligne négative ne crée jamais de prix ; une offre ne ferme que l'offre active du même fournisseur (on peut acheter le même produit chez deux fournisseurs) ; une offre identique à la même date n'est pas dupliquée ; les lignes de frais (livraison, consignes, indexation énergie) ne créent ni fiche ni prix ; une ligne au poids réel reste au kilo.
- **23 et 24/09/2026, « une seule facture »** : tout est déposé une fois et Pennylane centralise ; l'appli relit Pennylane. Une facture adressée à l'autre restaurant passe « à vérifier ». Les pièces archivées, à 0 € et les devis sont exclus. Fenêtre de 30 jours parce que certaines factures arrivent tard ; pas de doublon grâce à l'identifiant Pennylane.
- **24/09/2026** : un fournisseur désactivé n'est plus réactivé par un import ; aucune offre n'est écrite sur une fiche désactivée ; table de correspondance des noms de fournisseurs (un seul nom par fournisseur).
- **09/10/2026, actif / inactif** : une fiche désactivée (`is_active` faux) sort des listes, des compteurs, des commandes et du prochain inventaire ; ses offres sont fermées, jamais supprimées. Vérifié dans `PageProduits.tsx` (case « Afficher les désactivées » pour les revoir).
- **27/11/2026** : un produit encore utilisé dans une fiche technique active ne peut plus être désactivé (18 ingrédients étaient devenus introuvables et sans prix).
- **29/10/2026** : repas du personnel = case sur la fiche ; ces achats sont des avantages en nature, sortis des achats matières. Mercuriale retirée du menu, Variations de prix refaite.
- **30/10/2026 puis 25/11/2026, une fiche par restaurant** : les 142 fiches partagées ont été séparées. Une fiche n'appartient qu'à un restaurant ; cocher l'autre crée une copie ; un import qui retrouve une fiche de l'autre restaurant crée la copie de son côté.
- **04/11/2026** : après chaque import, l'écran dit ce qui a changé produit par produit (demande de Paul). **05/11/2026** : les prix d'achat ne sont visibles que des administrateurs et managers.
- **22 au 26/11/2026, doublons** : un choix par paire puis une seule validation (l'ancien « Tout fusionner » fusionnait des produits seulement voisins) ; les « pas un doublon » sont en base, plus dans le navigateur ; jamais de doublon entre les deux restaurants ; fusion sans perte de prix.
- **23 et 24/11/2026** : chaque fiche « à contrôler » dit quoi vérifier ; l'ancienne page détaillée d'un produit est retirée.
- **05/12/2026** : TVA à l'achat sur chaque fiche (lue sur la dernière facture, sinon d'après la catégorie ; une saisie à la main n'est jamais remplacée). Liste Metro rangée par rayon du magasin.
- **07/12/2026** : chaque fiche a un usage (cuisine, épicerie ou les deux) ; les produits d'épicerie ne se proposent plus dans les fiches techniques.
- **10/12/2026** : la fiche produit s'ouvre en volet à droite par-dessus la fiche technique, sans changer de page (demande de Paul). Les pages qui le permettent montent `VoletProduitHote` : la Carte et les listes d'ingrédients des recettes.
- **Analyseurs réellement présents : 18, et non 9 comme l'écrit `CLAUDE.md`** : Armor, Bar Spirits, Le Père Billard, Carniato, Cafés Celtik, Cozigou, Elien, Maison Hardy, LMDW, Mael, Masse, Metro, Ouest Boissons, Pomona TerreAzur, SDPF, Snak, Sum, Vinoflo. S'y ajoute la lecture par l'IA pour les autres fournisseurs et les photos.

## Pièges à éviter

- Ne jamais écrire `cost_per_unit` : la base refuse.
- Il existe un index unique « une seule offre active par produit et par fournisseur » : fermer l'ancienne offre avant d'en créer une nouvelle (voir `PageProduits.tsx` et `prix-a-valider`).
- Ajouter un fournisseur demande cinq endroits : l'analyseur, `registry.ts`, `invoiceDetector.ts`, la route `/api/invoices/<nom>` et la liste de `src/app/invoices/page.tsx`. Cafés Celtik est dans le registre et le détecteur mais n'a ni route ni entrée dans la liste de la page : il ne passe que par la récupération automatique.
- Les lignes de facture n'ont pas de lien direct vers la fiche : tout passe par le rapprochement (référence, alias, nom). Changer le nom d'une fiche peut casser un rattachement par nom ; préférer un alias.
- Les fonctions serveur sont limitées à 60 secondes : les rattrapages se font par petits lots (`limit`, lots de l'écran Lignes en attente).
- Les lectures de plus de 1 000 lignes doivent être paginées (corrigé le 03/11/2026), et les requêtes « par identifiants » se font par paquets de 150.
- `pdfToText` vide le tampon qu'on lui donne : toujours lui passer une copie si le fichier ressert (lecture par l'IA).
- Les en-têtes du classeur Excel sont la clé de la réimportation : ne pas les renommer.
- Ne pas confondre `src/lib/invoices` (utilisé) et `src/lib/parsers` (ancien jeu d'analyseurs).
- Le dossier `apps-script/factures-drive` contient des identifiants de dossiers Drive et une adresse de compte dans son README : ne pas les recopier ailleurs.

## Liens avec les autres domaines

- **Carte et fiches techniques** : le coût des recettes vient des offres de ce domaine ; le volet produit s'ouvre depuis les fiches ; un produit utilisé dans une fiche ne se désactive pas.
- **Commandes, réception, stock et inventaire** : mêmes fiches et mêmes fournisseurs ; une réception peut créer un alias ; les factures rattrapent les réceptions non validées (30/11/2026) ; `BlocStock` affiche le stock dans la fiche ; la mercuriale PDF sert à l'écran des commandes.
- **Finances et Pennylane** : les factures viennent de Pennylane (`src/lib/pennylane/api.ts`) ; `/achats` compare avec `charges_detail` ; la TVA à l'achat sert à comparer TVA payée et collectée.
- **Cave** : utilise aussi la validation des baisses de prix (`src/components/cave/Cave.tsx`).
- **Clients et événements** : `/api/factures/pdf` leur appartient (factures clients).
- **RH** : repas du personnel (relevé du mois pour le cabinet).

## À vérifier (ce dont tu n'es pas sûr)

- Allergènes déjà en base : 379 produits actifs ont une liste remplie (25/12/2026), dont 363 créés par un import ; rien ne dit lesquelles viennent du nom et lesquelles de Paul. Aucune liste vide enregistrée. Dans la fiche produit, enregistrer sans allergène écrit « non renseigné » (`PageProduits.tsx`, enregistrement de la fiche).
- Droits incohérents : `/achats` est réservé à l'administrateur dans la page mais ouvert aux managers dans `rbac.ts` ; `/fournisseurs/[id]` n'a pas de garde dans son fichier. Je n'ai pas vérifié si une garde générale (menu, `canAccess`) couvre ces cas.
- Les routes `/api/invoices/<fournisseur>` vérifient qu'on est connecté, mais je n'ai pas vu de contrôle de rôle ; `/api/ingredients/merge` de même. La page est réservée à l'administrateur, pas forcément la route.
- Plusieurs tables n'ont pas de fichier de création dans `supabase/migrations` : `supplier_refs_ignorees`, `auto_import_factures`, `controle_factures_manquantes`, `supplier_portal_credentials`, `supplier_contacts`. Elles ont sans doute été créées directement en base ; non vérifié (base non consultée).
- `/api/ingredients/bulk-pack` et `/api/parsers/analyze` (avec `src/lib/parsers`) ne sont appelés par aucun écran : probablement à retirer, à confirmer.
- `src/lib/ocrVision.ts` (lecture Google Vision) et un ancien import de factures par e-mail (commit du 29/07/2026) : je n'ai pas vérifié s'ils servent encore.
- Le contrôle « déposée dans le Drive mais absente de Pennylane » est noté « à brancher » dans la tâche du lundi : il n'existe pas côté appli.
- `AUDIT.md` signalait 4 factures Metro absentes et 89 fiches « à contrôler » fin septembre : état actuel non vérifié.
- Heures des tâches : `vercel.json` est en UTC ; l'heure réelle à Saint-Malo (une ou deux heures de plus) n'a pas été contrôlée.
- La version du script Drive réellement en service chez Google n'est pas vérifiable depuis le dépôt.
