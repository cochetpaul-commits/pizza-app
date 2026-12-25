# Commandes fournisseurs, stock et inventaire

## En une phrase

Préparer et envoyer les commandes aux fournisseurs, contrôler ce qui est livré, compter le stock (inventaires) et en déduire un stock théorique et une proposition de commande.

## Pages

| Adresse | À quoi elle sert | Qui y a accès (vérifié dans le code) |
|---|---|---|
| `/commandes` | Accueil des commandes (en cours, à recevoir, reçues), écran de commande classique, écran simplifié pour l'équipe, envoi, réception, réclamations | Direction, managers, équipiers (`RequireRole` dans la page). Un équipier salle ou cuisine ne voit que les fournisseurs de son équipe (tri d'affichage, pas un droit) |
| `/commandes/theoriques` | Proposition de commande : ce qu'il faudrait commander d'après le stock théorique et la consommation | Permission `achats.edit` |
| `/commandes/personnel` | Repas du personnel : liste de courses partagée (Metro) et relevé du mois pour le cabinet | Permission `achats.edit` |
| `/stock` | N'existe plus : renvoie vers `/ingredients` (la Base produits porte la colonne Stock depuis le 10/10/2026) | Redirection |
| `/inventaire` | Liste des inventaires, création, et saisie « par zones » | Permission `achats.inventaire` |
| `/inventaire/[id]` | Inventaire « feuille » : saisie zone par zone dans l'ordre de la feuille papier, colis + unités, clôture | Direction et managers |
| `/settings/stock` | Réglages « Stock et doses » : recalcul des sorties de stock sur 30 jours, doses automatiques des touches de caisse. Bello Mio seulement (Piccola Mia n'a pas Popina) | Direction et managers |

## Routes serveur

| Route | Rôle |
|---|---|
| `/api/commandes/session` | Crée une commande (POST), la lit (GET), change son statut (PATCH). Refuse de poser « envoyée » à la main ; contrôle le droit de valider et le franco |
| `/api/commandes/ligne` | Ajoute, modifie ou retire une ligne ; recalcule le total HT. Refuse si la commande n'est plus en brouillon |
| `/api/commandes/active` | Brouillon en cours d'un fournisseur, avec ses lignes |
| `/api/commandes/historique` | Commandes passées d'un ou plusieurs fournisseurs ; sert aussi au tri « les plus commandés » (90 jours) |
| `/api/commandes/session-lignes` | Lignes d'une commande (dépliage de l'historique) |
| `/api/commandes/simplifiee` | Écran simplifié : articles, rayons, habituels, brouillon partagé ; quantités par personne ; épingler un produit (PATCH). Logique dans `src/lib/commandeSimplifiee.ts` |
| `/api/commandes/favori` | Coche ou décoche un produit favori (`ingredients.favori_commande`) |
| `/api/commandes/pdf` | Bon de commande en PDF |
| `/api/commandes/send-email` | GET : aperçu avant envoi (rien ne part). POST : envoi par e-mail (Resend) avec le PDF, ou enregistrement d'un envoi WhatsApp ; passe la commande en « envoyée » et écrit le journal |
| `/api/commandes/reception` | Contrôle de réception ligne par ligne ; à la validation, passe en « reçue » et crée les entrées de stock |
| `/api/commandes/reception/document` | Dépose et lit le bon de livraison ou la facture joint à une réception (espace privé `reception-documents`) |
| `/api/commandes/reception/relier` | Relie une ligne « hors commande » du bon à une ligne commandée et mémorise le code comme alias de la fiche |
| `/api/commandes/litiges` | Réclamations fournisseur : liste, changement d'état, envoi de la réclamation par e-mail |
| `/api/stock` | Stock théorique par produit |
| `/api/stock/movements` | Mouvements de stock d'un produit (lecture, ajout manuel) |
| `/api/stock/commandes-theoriques` | Calcul de la proposition de commande par fournisseur |
| `/api/stock/sync-ventes` | Recalcule les sorties de stock depuis les ventes sur une période (bouton des réglages) |
| `/api/stock/auto-doses` | Propose et applique des doses pour les touches de caisse liées à un produit |
| `/api/inventaires/[id]` | Actions sur un inventaire feuille : importer la feuille, ajouter ou créer un produit, clôturer, rouvrir (direction), supprimer |
| `/api/inventaire/pdf` | Export comptable d'un inventaire (valorisation HT) |
| `/api/cron/stock-sync` | Tâche de nuit (voir plus bas) |

## Tables et fonctions de la base

| Nom | Rôle | Lue / écrite par |
|---|---|---|
| `commande_sessions` | Une commande : fournisseur, restaurant, statut, type (jour ou précommande), total, date et destinataires d'envoi, document de réception | Routes `/api/commandes/*`, `src/app/commandes/page.tsx` (lecture), `receptionFacture.ts` |
| `commande_lignes` | Lignes d'une commande ; portent aussi le contrôle de réception (`etat_reception`, `qty_received`, `prix_recu`, `montant_reclame`) et la réclamation (`litige_statut`, `litige_note`). Il n'y a pas de table de litiges séparée | Routes commandes, réception, litiges |
| `commande_ligne_apports` | Qui a ajouté quelle quantité sur une ligne (commande à plusieurs) | `commandeSimplifiee.ts` |
| `commande_articles` | Article du bon de commande : un par fournisseur et produit, avec le conditionnement (`unite_commande`, `contenu_nb`, `element`, `element_qte`, `element_unite`), `precommande`, `toujours_affiche`, `hors_bon` | Lue par la commande simplifiée, l'envoi, l'inventaire ; écrite par des déclencheurs de la base et par la création rapide de l'inventaire |
| `commande_envois` | Journal des envois (qui, quand, à qui, réussi ou non, canal e-mail ou WhatsApp) | `/api/commandes/send-email` |
| `rayons_commande` | Rayons de l'écran de commande | Commande simplifiée, envoi, inventaire feuille |
| `courses_personnel` | Liste de courses des repas du personnel | `CoursesPersonnel.tsx` (depuis le navigateur) |
| `stock_movements` | Mouvements de stock : inventaire, réception, facture, vente | Réception, `syncVentes.ts`, `receptionFacture.ts`, `calculStock.ts`, inventaires |
| `inventaires`, `inventaire_lignes` | Inventaire et ses lignes comptées (colis, unités, zone, coût figé) | Pages inventaire (navigateur), `inventaireServeur.ts`, `inventaireValoServeur.ts`, `calculStock.ts` |
| `storage_zones`, `ingredient_zones` | Zones de stockage par restaurant et emplacements d'un produit | Inventaire, commandes |
| `popina_dose_map`, `popina_products`, `ventes_lignes` | Touches de caisse, doses et ventes (lecture pour sortir le stock) | `syncVentes.ts`, `/api/stock/auto-doses` |
| `suppliers` (colonnes du domaine) | `commande_simplifiee`, `envoi_equipier`, `equipe`, `delivery_schedule`, `franco_minimum`, `franco_bouteilles`, `franco_litres`, canal WhatsApp | Lecture par les commandes ; réglées sur la fiche fournisseur |
| `supplier_contacts.send_orders` | Contacts qui reçoivent les commandes | `commandeEnvoi.ts`, litiges |
| Fonction `inventaire_replace_movements` | Remplace en une fois les mouvements d'un inventaire clôturé | `inventaireServeur.ts`, `src/app/inventaire/page.tsx` |
| Fonction `inventaire_figer_couts` | Fige les coûts sur les lignes à la clôture | `inventaireValoServeur.ts` |
| Déclencheurs sur `ingredients` et `supplier_offers` | Tiennent `commande_articles` à jour d'après la fiche produit et les offres | Migrations `20260930150000_…` et `20261126120000_…` |
| Déclencheur `commande_session_interdire_suppression` | Interdit de supprimer une commande envoyée ou reçue | Migration `20261008120000_…` |

## Tâches automatiques

- `/api/cron/stock-sync`, tous les jours à 06:00 UTC (`vercel.json`), après la synchronisation de la caisse de 05:00. Protégée par `CRON_SECRET`.
  1. Pour chaque restaurant, transforme les ventes de la veille en sorties de stock (`src/lib/stock/syncVentes.ts`). Rejouable : les mouvements du jour sont remplacés.
  2. Fait entrer en stock les factures récentes qui ne l'ont pas encore été (`rattraperFacturesRecentes` dans `src/lib/stock/receptionFacture.ts`).
- Le même rattrapage par facture est aussi appelé à l'import d'une facture (`src/lib/invoices/importEngine.ts`, domaine Factures).
- Aucune tâche automatique n'envoie de commande ni d'e-mail à un fournisseur.

## Fichiers clés

Règles (sans accès à la base, testées) :
- `src/lib/commandeArticles.ts` : libellés et prix du conditionnement. Test `commandeArticles.test.ts`.
- `src/lib/commandeHabituels.ts` : produits habituels sur 90 jours, quantité médiane par livraison. Test `commandeHabituels.test.ts`.
- `src/lib/commandeLivraison.ts` : date de livraison d'après le planning du fournisseur, à l'heure de Paris. Test `commandeLivraison.test.ts`.
- `src/lib/commandeTri.ts` : tris du bon de commande.
- `src/lib/commandeEquipe.ts` : fournisseurs visibles par équipe (salle, cuisine). Test `commandeEquipe.test.ts`.
- `src/lib/francoLitres.ts` : minimum de commande en litres. Test `francoLitres.test.ts`.
- `src/lib/envoiGardeFou.ts` : blocage des envois hors production. Test `envoiGardeFou.test.ts`.
- `src/lib/reception.ts`, `src/lib/rapprochementReception.ts` : états de contrôle, montant à réclamer, rapprochement bon / commande. Tests `reception.test.ts`, `rapprochementReception.test.ts`.
- `src/lib/inventaire.ts`, `src/lib/inventaireValorisation.ts` : conditionnement compté, valorisation. Tests `inventaire.test.ts`, `inventaireCreation.test.ts`, `inventaireValorisation.test.ts`.
- `src/lib/stock/unites.ts`, `src/lib/stock/calculStock.ts` : unité de stock et calcul du stock théorique. Test `stockUnites.test.ts`.
- `src/lib/rayons.ts`, `src/lib/rayonsEpicerie.ts` : rayons et couleurs. Test `rayonsEpicerie.test.ts` (les rayons Metro sont dans `src/lib/metro/rayons.ts`, test `rayonsMetro.test.ts`).

Côté serveur :
- `src/lib/commandeSimplifiee.ts`, `src/lib/commandeEnvoi.ts` (destinataires, droits d'envoi, franco), `src/lib/commandePdf.tsx`.
- `src/lib/inventaireServeur.ts`, `src/lib/inventaireValoServeur.ts`.
- `src/lib/stock/syncVentes.ts`, `src/lib/stock/receptionFacture.ts` (test `receptionFacture.test.ts`).

Écrans :
- `src/app/commandes/page.tsx` (2 734 lignes : accueil et écran classique).
- `src/components/commandes/` : `CommandeSimplifiee.tsx`, `CommandesBureau.tsx`, `Reception.tsx`, `Litiges.tsx`, `CommandesTheoriques.tsx`, `CoursesPersonnel.tsx`, `SelecteurTri.tsx`, `BarreCommande.tsx`.
- `src/app/inventaire/page.tsx`, `src/app/inventaire/[id]/page.tsx`, `src/components/inventaire/`.
- `src/hooks/useMajCommande.ts` : l'écran se recharge quand quelqu'un d'autre modifie la commande.

## Décisions prises et pourquoi

- 17/07/2026 : mouvements de stock et stock théorique ; une réception validée fait entrer la marchandise en stock.
- 04/08/2026 : tâche de nuit ventes → sorties de stock.
- 27/09/2026 : écran simplifié pour l'équipe (Maël d'abord), sur la table `commande_articles`. Les habituels sont la médiane par livraison, convertie par le montant, parce que Maël facture à la semaine et sans unité fiable.
- 27/09/2026 : garde-fou d'envoi. Les previews et les postes locaux partagent la base de production : hors production, un envoi vers une adresse hors du domaine du restaurant est refusé en entier.
- 27/09/2026 : statut « envoyée » et journal `commande_envois` ; envoi aux seuls contacts cochés « Commandes », sans copie fixe.
- 28/09/2026 : `envoi_equipier` séparé de `commande_simplifiee`. Le second ne choisit que l'écran ; le premier dit si un équipier peut envoyer lui-même (Maël, Terre Azur). Sinon il prépare et un manager envoie.
- 28/09/2026 : précommande du mercredi chez Maël, dans un brouillon séparé (`commande_sessions.type`).
- 30/09/2026 : le conditionnement se saisit sur la fiche produit et `commande_articles` en est dérivé par déclencheur. La tuile séparée « Commande chez … » doublonnait et faussait le réglage.
- 30/09/2026 : inventaire « feuille » (ordre de la feuille papier, colis + unités, saisie à plusieurs en direct).
- 08/10/2026 : une commande envoyée ou reçue ne se supprime plus (quatre commandes avaient disparu sans trace) ; on l'annule.
- 10/10/2026 : page Stock fondue dans la Base produits. Contrôle de réception ligne par ligne, document joint, réclamations avec e-mail.
- 15/10/2026 : envoi bloqué sous le franco du fournisseur ; seule la direction peut forcer.
- 20/10/2026 : envoi par WhatsApp pour Maël. L'appli ne poste rien : la personne partage le PDF depuis son téléphone, l'appli enregistre l'envoi.
- 21/10/2026 : minimum de commande en litres (fournisseur de glaces, 10 L).
- 05/11/2026 : commandes et réceptions signées par l'employé de la tablette ; une commande validée ne se modifie plus sans repasser en brouillon ; prix d'achat réservés à la direction et aux managers.
- 25/11/2026 : chaque restaurant gère ses fiches ; clôture d'inventaire côté serveur avec coûts figés.
- 26/11/2026 : nettoyage des articles de commande croisés entre restaurants (doublons dans la commande simplifiée) et garde dans le déclencheur.
- 30/11/2026 : une seule unité de stock par produit (pièce, kilo ou litre), conversion à la lecture. Avant, on additionnait pièces, colis et grammes. Les factures font entrer le stock quand la réception n'a pas été validée, car l'équipe valide rarement les réceptions.
- 15/12/2026 : colonne `hors_bon` : un article sort du bon simplifié sans perdre sa fiche ni son colisage. Bons de Maël et de Pomona / Terre Azur triés à la main par le gérant (116 et 46 articles retirés à Bello Mio, d'après la migration).
- 16/12/2026 : filtre par fournisseur, et liste limitée à l'équipe (salle ou cuisine) pour les équipiers.
- 17/12/2026 : un produit désactivé n'est plus proposé nulle part (écran classique, écran simplifié, proposition de commande). Tri du bon : par rayon, les plus commandés, ou A → Z ; le choix est retenu sur l'appareil, rien en base.

## Pièges à éviter

- Les statuts réels sont `brouillon`, `en_attente`, `validee`, `envoyee`, `recue`, `annulee`. `en_attente` est un ancien statut (affiché « legacy »). Le parcours courant est brouillon → (validée) → envoyée → reçue.
- « Envoyée » n'est posé que par `/api/commandes/send-email`. Ne jamais le poser autrement.
- `hors_bon` ne joue que sur l'écran simplifié. L'écran classique ne lit pas `commande_articles` : il part des offres et des fiches. Pour remettre un article, repasser `hors_bon` à faux ; ne pas supprimer la ligne (l'inventaire et les factures s'en servent pour le colisage).
- Ne pas modifier le conditionnement directement dans `commande_articles` : le déclencheur le réécrit d'après la fiche produit. Seuls `precommande`, `toujours_affiche` et `hors_bon` sont propres à l'article.
- Le garde-fou ne bloque pas en production : là, un appui sur « Envoyer » part chez le vrai fournisseur. Hors production il bloque tout l'envoi dès qu'une adresse est extérieure. Il ne couvre pas le partage WhatsApp, fait par le téléphone.
- Bello Mio et Piccola Mia ne se mélangent jamais : toujours la fiche fournisseur et les fiches produits du restaurant courant.
- Les mouvements gardent leur quantité et leur unité d'origine. Un mouvement impossible à convertir (poids d'une pièce manquant) est signalé et non additionné : ne pas le forcer.
- Une réception validée à la main retire les entrées de stock venues de la facture : c'est le contrôle manuel qui fait foi. Ne pas créer d'entrée en double.
- Listes de plusieurs centaines d'identifiants : découper les requêtes (URL trop longue) et lire toutes les pages (limite de 1 000 lignes).
- Heure limite et date de livraison se calculent à l'heure de Paris, jamais à celle du serveur.
- `src/app/commandes/page.tsx` est très longue ; l'audit demande de la découper, à faire prudemment.

## Liens avec les autres domaines

- Base produits et fournisseurs : fiches (`ingredients`), offres (`supplier_offers`), fiches fournisseurs et contacts. Le conditionnement, le rayon, le stock minimum et l'objectif viennent de la fiche. La Base produits affiche le stock théorique.
- Factures : l'import d'une facture alimente les habituels, rattrape le stock et se compare à la commande.
- Caisse et ventes (Popina) : les ventes font sortir le stock ; les doses relient une touche à un produit.
- Carte et fiches techniques : une vente de plat sort les ingrédients de sa fiche ; les préparations maison sont valorisées au coût de leur recette dans l'inventaire.
- Équipe et droits : rôles, permissions `achats.edit` et `achats.inventaire`, exception « Valider les commandes », mode tablette (signature des actions).
- Finances : l'export d'inventaire valorisé part au cabinet ; le relevé des repas du personnel aussi.
- Notifications : une commande validée prévient la direction.

## À vérifier

- CLAUDE.md annonce les statuts « brouillon → en_attente → validee → recue » : ce n'est plus exact (voir les pièges). À corriger dans le nouveau CLAUDE.md.
- La liste exacte des fournisseurs en écran simplifié et en envoi par équipier est dans la base (`suppliers`), non relue ici. Les migrations citent Maël, Terre Azur, Carniato et Cozigou.
- Les chiffres du tri des bons (116 et 46 articles) viennent du commentaire de la migration, pas d'un comptage en base. Je n'ai pas vérifié que toutes les migrations du domaine sont appliquées.
- Franco en bouteilles (`franco_bouteilles`) : le contrôle serveur du franco en euros est sauté quand il est renseigné. Je n'ai pas trouvé de blocage serveur en bouteilles ; à confirmer à l'écran.
- `/api/stock/commandes-theoriques` écarte les produits désactivés et les fournisseurs inactifs. Je n'ai pas vérifié si le stock théorique affiché dans la Base produits écarte aussi les fiches désactivées.
- L'écran `/inventaire` garde la saisie « par zones » à côté de la « feuille » : je n'ai pas établi lequel est encore utilisé, ni si le premier est à considérer comme ancien.
- Droits des routes du stock, relus le 25/12/2026. Constat dans `main` : `/api/stock/auto-doses` sans contrôle de rôle ni d'établissement ; `/api/stock/sync-ventes` et l'écriture de `/api/stock/movements` ouverts à tout compte de l'établissement ; `/api/stock/commandes-theoriques` renvoie les prix d'achat à tout compte de l'établissement. Correction sur la branche `claude/optimistic-fermi-xytu27` (pas en ligne, à relire par la discussion Sécurité) : les trois premières réservées à la direction et aux managers (`src/lib/stock/accesServeur.ts`), doses et ajustements limités aux fiches de l'établissement ou partagées avec lui (colonne `establishments`, après la relecture Sécurité du 25/12), montants de la proposition masqués sans le droit de voir les montants (`montantsAutorises`). Non essayé avec de vrais comptes. La lecture de `/api/stock` et de `/api/stock/movements` reste ouverte aux comptes de l'établissement (quantités seulement).
- `courses_personnel` est écrite depuis le navigateur : les règles d'accès de la table n'ont pas été relues.
- Branches distantes liées au domaine (`feat/commandes-mael-etape1` à `4`, `feat/inventaire-etape1`, `fix/commande-fiche-produit`, `fix/commande-latence`, `fix/ecran-commande`) : leur état (fusionnée ou non) n'a pas été vérifié ici.
- Les tests n'ont pas été lancés (lecture seule).
