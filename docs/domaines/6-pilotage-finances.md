# Pilotage, ventes et finances

## En une phrase

Tout ce qui répond à « combien on vend, combien ça coûte, combien il reste » : les ventes lues dans les caisses
(Popina pour Bello Mio, Kezia pour Piccola Mia), les charges lues dans Pennylane, la clôture de caisse du soir,
les objectifs, les simulations et les accueils chiffrés.

## Pages

Les droits viennent de `src/lib/permissions.ts` : par défaut, « Ventes et indicateurs » (`performances.view`),
« Marges et pilotage » (`performances.pilotage`), « Voir les montants » (`performances.show_money`) et « Clôture »
(`caisse.cloture`) sont ouverts aux managers et aux administrateurs, fermés aux équipiers (sauf exception posée
sur la fiche de l'employé).

| Adresse | À quoi elle sert | Qui y a accès |
|---|---|---|
| `/analyse/chiffre-affaires` | Le chiffre d'affaires de la période, par jour, midi, soir, à emporter | `performances.view` |
| `/analyse/couverts` | Couverts, ticket moyen, remplissage | `performances.view` |
| `/ventes` | « Par produit » : tendance des ventes par catégorie, sous-catégorie et produit, zoom sur un produit | `performances.view` |
| `/analyse/vue-ensemble` | Vue d'ensemble d'un restaurant : dernière journée, semaine, mois (charges couvertes le…), année | `performances.pilotage` |
| `/analyse/marge` | « Résultat » : cascade CA, marge, EBE mois par mois, TVA, dépenses par catégorie ; bouton pour relire Pennylane | `performances.pilotage` |
| `/analyse/charges` | Chaque poste de charges du mois, sa part du CA, un repère de la profession ; montant fixé à la main | `performances.pilotage` (écriture : administrateurs) |
| `/analyse/depenses` | Toutes les dépenses Pennylane par poste et catégorie, avec le détail des factures | `performances.pilotage` |
| `/analyse/plats` | Rentabilité des plats (coût théorique des fiches × ventes) | `performances.pilotage` |
| `/analyse/masse-salariale` | Coût estimé de l'équipe face à la paie réelle ; paie exceptionnelle et pourboires mis à part | `performances.pilotage` |
| `/analyse/ca-personne` | CA par heure et par personne (heures du planning) | `performances.pilotage` |
| `/analyse/simulations` | Simulateur d'embauche, statuts des gérants, régime de croisière. Hors du menu depuis le 30/10/2026 : on y arrive par Objectifs ou par Paramètres | `performances.pilotage` |
| `/objectifs` | Rythme de croisière, budget par poste, « Et si… », réglages | `performances.pilotage` |
| `/cloture` | Clôture de caisse du soir (Bello Mio seulement dans le menu), récap du mois | `caisse.cloture` |
| `/dashboard` | Accueil des administrateurs : la vue d'ensemble, les deux restaurants additionnés | administrateurs du groupe |
| `/bello-mio`, `/piccola-mia` | Accueil « point du jour » de chaque restaurant | tous les rôles connectés |
| `/mon-tableau` | Tableau personnel de l'employé selon son poste (bar, cuisine, salle) | tous |
| `/session` | Changer de restaurant ou passer en vue groupe | tous |
| `/settings/finance` | Cibles de coût (matière, boissons), taux de charges, TVA par défaut | administrateurs du groupe |

Pages anciennes ou en double (le code le montre) :

- `/pilotage` : ancienne page « Tableau de bord », supprimée le 15/08/2026. Ne fait plus que renvoyer vers
  `/dashboard` (administrateurs) ou `/mon-tableau` (les autres).
- `/groupe` : ne fait plus que renvoyer vers `/dashboard`. La page d'entrée `src/app/page.tsx` y envoie encore
  les administrateurs, d'où un double saut.
- `/dashboard` et `/analyse/vue-ensemble` affichent le même composant (`VueEnsemble`). Ce n'est pas un doublon
  à supprimer : la première est l'accueil du groupe, la seconde l'entrée du menu Pilotage.
- `/rentabilite` : fusionnée dans `/analyse/marge` le 30/10/2026 (renvoi). La route `/api/rentabilite` sert encore.
- `/ventes/marges` : remplacée par `/analyse/plats` le 29/10/2026 (renvoi). La route `/api/ventes/marges` sert encore.
- `/finances` : citée dans `CLAUDE.md`, n'existe plus. La trésorerie a été retirée le 21/08/2026 (remplacée par Pennylane).

## Routes serveur

Toute route `/api/*` exige une session valide (`src/middleware.ts`), sauf les tâches planifiées et le widget,
qui ont leur propre garde.

| Route | Rôle |
|---|---|
| `/api/ventes/stats` | Indicateurs de ventes d'une période (Popina ou Kezia), avec mémoire en base (`ventes_stats_cache`) |
| `/api/ventes/produits` | Tendance par produit et zoom produit |
| `/api/ventes/marges` | Coût théorique et marge par plat ; appelée aussi par la Carte et par `/api/rentabilite` |
| `/api/ventes/articles`, `/api/ventes/articles/import` | Articles de caisse de Piccola Mia (import d'un fichier Kezia) ; utilisées par l'onglet Articles de la production |
| `/api/analyse/marge` | Mois par mois : CA, charges Pennylane par poste, TVA, événementiel facturé |
| `/api/analyse/charges` | GET : postes du mois et repères. PUT : fixe un montant à la main (administrateurs) |
| `/api/analyse/depenses` | Dépenses Pennylane par poste et catégorie |
| `/api/analyse/heures` | Heures par jour et par équipe pour le CA par personne |
| `/api/analyse/paie-ajustements` | Paie exceptionnelle et pourboires à sortir de la paie courante |
| `/api/rentabilite` | Cascade CA, marge brute, EBE (ventes, coût théorique, Pennylane, inventaires) |
| `/api/pilotage/point` | Données de la vue d'ensemble, un ou plusieurs restaurants |
| `/api/pilotage/objectifs` | Objectifs et capacités de salle ; `?equipe=1` ne rend qu'un résumé pour le tableau de l'équipe |
| `/api/objectifs` | Tout pour la page Objectifs ; PUT enregistre les réglages |
| `/api/cloture` | Clôture du jour, historique, enregistrement et validation |
| `/api/cloture/flatpay` | Dépôt des transactions lues dans un export du terminal de paiement |
| `/api/cloture/recap-mois` | Récap du mois en PDF, format ticket ou A4 |
| `/api/pennylane/sync` | POST : relance la lecture Pennylane (administrateurs). GET : tâche planifiée |
| `/api/kezia` | Import manuel d'un journal Kezia |
| `/api/meteo` | Lecture de la météo enregistrée ; `?action=fetch` : tâche planifiée |
| `/api/mon-tableau` | Chiffres personnels de l'employé connecté (ou identifié sur la tablette) |
| `/api/widget/ca` | Chiffres du jour pour le widget iPhone, protégé par un jeton propre |
| `/api/pilotage/annual`, `/api/pilotage/costs`, `/api/ventes/import`, `/api/ventes/pdf` | Anciennes routes : plus aucun écran ne les appelle (voir « À vérifier ») |

## Tables et fonctions de la base

| Nom | Rôle | Lue / écrite par |
|---|---|---|
| `ventes_lignes` | Lignes de vente Popina (Bello Mio) | Écrite par `/api/cron/popina-sync` (et l'ancien `/api/ventes/import`) ; lue par presque tout le domaine |
| `popina_sync_log` | Journal de chaque synchronisation Popina | Écrite par `/api/cron/popina-sync` |
| `daily_sales` | Une ligne par jour de caisse Kezia (Piccola Mia) : CA, rayons, règlements, TVA | Écrite par `src/lib/kezia/ingest.ts` et `/api/kezia` ; lue par `/api/ventes/stats` |
| `ventes_stats_cache`, `ventes_version` | Mémoire des indicateurs tant que les ventes de la période n'ont pas changé | `/api/ventes/stats` |
| `ventes_ca_periode`, `ventes_services_periode`, `ventes_produits_periode_v2`, `ventes_par_produit`, `ventes_par_produit_sc`, `ventes_recap_mois` | Fonctions d'agrégat des ventes | Routes analyse, objectifs, pilotage, clôture |
| `accueil_ventes_jour`, `accueil_compteurs` | Fonctions des accueils par restaurant | `AccueilEtablissement.tsx`, depuis le navigateur |
| `charges_mensuelles` | Charges Pennylane par mois et par poste | Écrite par `src/lib/pennylane/syncCharges.ts` ; lue par `chargesParMois.ts`, `/api/rentabilite` |
| `charges_detail` | Détail des factures et prélèvements par catégorie Pennylane | Écrite par la même synchronisation ; lue par Dépenses, Charges, Rentabilité, accueil |
| `charges_corrections` | Montants de charges fixés à la main (mois, poste, HT, taux de TVA, « tous les mois », date de fin) | `/api/analyse/charges`, `chargesParMois.ts` |
| `paie_ajustements` | Primes, soldes de tout compte, pourboires à sortir de la paie courante | `/api/analyse/paie-ajustements`, `chargesParMois.ts`, `/api/rentabilite` |
| `tva_mensuelle` | TVA du mois lue dans Pennylane | Écrite par `syncCharges.ts` ; lue par `/api/analyse/marge` |
| `evenementiel_pennylane` | Devis et factures clients de Piccola Mia | Écrite par `syncEvenementiel.ts` ; comptée dans le CA et le Résultat |
| `objectifs` | Objectifs et capacités de salle par restaurant | `/api/pilotage/objectifs`, `/api/objectifs`, `/api/analyse/marge` |
| `etablissement_params` (clé `objectifs`) | Réglages de la page Objectifs | `/api/objectifs`, `/api/pilotage/point` |
| `etablissements` | Cibles de coût, taux de charges, taux horaire moyen, jours de fermeture | `/settings/finance` (depuis le navigateur), plusieurs routes |
| `clotures` | Clôture du soir : saisie, verdict, corrections, contrôle de la nuit | `/api/cloture`, `/api/cloture/recap-mois`, `/api/cron/cloture-controle` |
| `flatpay_transactions` | Paiements par carte importés du terminal, sans numéro de carte | `/api/cloture/flatpay`, `/api/cloture`, contrôle de la nuit |
| `meteo_daily` | Météo du jour et prévisions | Écrite par `/api/meteo` ; lue par l'accueil, les ventes, les réservations |
| `v_ca_journalier` et fonctions `widget_*` | Agrégats du widget | `/api/widget/ca` |
| `articles_vente` | Articles de caisse Kezia | `/api/ventes/articles*` |

## Tâches automatiques

Horaires de `vercel.json`, en heure UTC (Paris : +1 h l'hiver, +2 h l'été). Toutes sont gardées par
`src/lib/cronAuth.ts` : sans le secret des tâches planifiées dans l'hébergement, elles répondent 503.

| Tâche | Quand | Ce qu'elle fait |
|---|---|---|
| `/api/cron/popina-sync` | 5 h chaque jour | Relit dans Popina aujourd'hui et hier, remplace les lignes du jour dans `ventes_lignes`. Saute les jours de fermeture. `?day=` ou `?days=` (14 au plus) pour rattraper à la main |
| Tâche de base de données « popina-sync-horaire » | Toutes les heures | Appelle la même route. Elle vit dans la base, pas dans le dépôt. Son texte contient un secret : ne pas l'afficher ni le copier |
| `/api/pennylane/sync` | 6 h | Relit le mois en cours et le précédent pour chaque restaurant dont le dossier a une clé |
| `/api/cron/pennylane-evenementiel` | 6 h 20 | Devis et factures clients de Piccola Mia (détail dans le domaine Événementiel) |
| `/api/meteo?action=fetch` | 7 h | Enregistre les prévisions |
| `/api/cron/kezia-drive` | 7 h 30 | Cherche dans le dossier partagé les journaux Kezia manquants des 45 derniers jours et les importe |
| `/api/cron/kezia-ingest` | À la demande | Dépôt d'un journal Kezia par l'automate de messagerie. Pas dans `vercel.json` |
| `/api/cron/cloture-controle` | 23 h 15, puis 6 h (`?passe=matin`) | Compare le vrai rapport de fin de journée Popina à la clôture saisie ; prévient les administrateurs en cas d'écart. La passe du matin ne tourne que si le rapport manquait |

## Fichiers clés

- Ventes : `src/lib/popinaClient.ts`, `src/lib/popina/mapper.ts`, `src/lib/kezia/keziaParser.ts`, `src/lib/kezia/row.ts`,
  `src/lib/kezia/ingest.ts`, `src/lib/analyse/produitsPeriode.ts`, `src/lib/analyse/sousCategories.ts`,
  `src/components/analyse/useStatsVentes.ts`, `src/lib/pilotageRange.ts` (période partagée entre les pages).
- Charges : `src/lib/pennylane/api.ts` (lecture seule), `syncCharges.ts`, `posteParCompte.ts`,
  `src/lib/analyse/chargesParMois.ts`, `charges.ts` (repères), `corrections.ts`, `depenses.ts`, `categoriesParMois.ts`.
- Pilotage : `src/lib/pilotage/point.ts`, `src/lib/exercice.ts`, `src/lib/objectifs.ts`, `src/lib/scenarios.ts`,
  `src/components/pilotage/VueEnsemble.tsx`, `src/components/objectifs/*`, `src/components/analyse/*`
  (`gabarit.ts` et `Blocs.tsx` pour la mise en page commune).
- Simulations : `src/components/analyse/Simulations.tsx`, qui affiche `src/components/rh/SimulationContent.tsx`
  et `src/components/rh/CroisiereSimulateur.tsx`.
- Clôture : `src/lib/cloture.ts`, `fondCaisse.ts`, `flatpay.ts`, `controleNuit.ts`, `clotureMois.ts`,
  `clotureMoisPdf.tsx`, `clotureMoisA4.tsx`, `src/components/cloture/Cloture.tsx`.
- Montants : `src/lib/montantsServeur.ts` (serveur), `src/lib/useVoirMontants.ts` (écran).
- Accueils : `src/components/accueil/AccueilEtablissement.tsx`, `src/app/page.tsx` (aiguillage à la connexion).
- Tests (`src/lib/__tests__`) : `cloture`, `clotureMois`, `controleNuit`, `flatpay`, `fondCaisse`, `pourboires`,
  `objectifs`, `scenarios`, `seuilsCroisiere`, `pilotagePoint`, `chargesReperes`, `depenses`, `categoriesParMois`,
  `produitsPeriode`, `sousCategories`, `posteParCompte`, `exerciceTvaFuts`, `texteBrut`.
- Sans utilisateur trouvé dans le code : `src/lib/bankParser.ts` (relevés de banque, reste de l'ancienne
  trésorerie) et `src/components/charts/DailyCaBarChart.tsx`.

## Décisions prises et pourquoi

- 15/08/2026 : page « Tableau de bord » (`/pilotage`) supprimée, ce n'était pas la vision voulue.
- 16/08/2026 : les achats, charges et salaires réels viennent de Pennylane, car toutes les factures y arrivent,
  alors que l'appli ne voit que les fournisseurs de la mercuriale. Pennylane est lu, jamais modifié.
- 21/08/2026 : page Trésorerie retirée, Pennylane la remplace.
- 22/08/2026 : une seule période choisie pour toutes les pages de pilotage, gardée dans le navigateur.
- 24/08/2026 : l'hébergeur n'accepte que des tâches quotidiennes et la tâche horaire bloquait les mises en ligne.
  La tâche Popina est donc quotidienne chez l'hébergeur, et la cadence horaire passe par la base de données.
- 03/09/2026 : journaux Kezia importés automatiquement (dépôt par automate, puis relecture du dossier partagé).
  Un récapitulatif mensuel (dates de début et de fin différentes) est refusé pour ne pas fausser une journée.
- 03/09/2026 : toute route serveur refuse sans session ; tâches planifiées fermées par défaut.
- 10/10/2026 : clôture de caisse de Bello Mio. Règle du gérant : aucun écart toléré, la caisse doit tomber juste
  au centime avant validation. Le terminal de paiement et la caisse ne sont pas reliés : l'équipe recopie, l'appli compare.
- 16/10/2026 : contrôle de la nuit sur le vrai rapport Popina, pour repérer une correction faite mais pas recopiée.
- 27/10/2026 : menu Pilotage rangé « une question par page ».
- 29/10/2026 : la masse salariale est rattachée au mois travaillé (payée le mois suivant) ; primes, soldes de tout
  compte et pourboires centralisés en sont sortis. Les catégories Pennylane sont rattachées par numéro de compte :
  un nom peut changer sans casser la lecture.
- 30/10/2026 : Résultat et Marge fusionnés ; Simulations sortie du menu ; Piccola Mia pilotée sur les journaux
  Kezia ; les équipiers ne lisent qu'un résumé (`?equipe=1`), le reste est réservé aux responsables.
- 05/11/2026 : coûts, prix et marges visibles seulement des responsables, jamais sur la tablette partagée.
- 22/11/2026 : Piccola Mia compte en « sur place » et « à emporter », pas en midi et soir.
- 02/12/2026 : seule exception à la règle des montants sur tablette : le récap du mois, imprimable par un
  responsable identifié par son code, parce que l'imprimante à tickets est reliée à la tablette de la caisse.
- 08/12/2026 : l'accueil est la vue d'ensemble, par restaurant et pour le groupe (les deux additionnés, chacun
  gardant son taux de matière et ses charges). Page Charges avec repères par activité : restaurant traditionnel
  pour Bello Mio ; traiteur, épicerie fine et événementiel pour Piccola Mia (plus d'achats, moins de personnel).
- 08/12/2026 : un montant de charge peut être fixé à la main quand Pennylane est incomplet ce mois-là.
- 09/12/2026 : l'exercice va du 1er octobre au 30 septembre. C'est la période par défaut du Résultat, avec dates
  libres et année civile à côté. Les charges se saisissent en hors taxe ou en TTC avec leur taux de TVA ; l'écran
  montre hors taxe, TVA et TTC, et c'est toujours le hors taxe qui est retenu.
- 20/12/2026 : les heures viennent du planning de l'appli ; l'ancien outil de planning n'est plus lu que pour l'historique.
- Coût d'une équipe : le planning l'estime avec le taux horaire moyen de l'établissement augmenté des cotisations
  patronales ; la page Masse salariale l'estime avec les contrats et 42 % de charges, puis affiche la paie réelle
  de Pennylane dès qu'elle est passée.

## Pièges à éviter

- Ne jamais écrire dans Popina, Kezia ni Pennylane. Le code ne fait que lire ; garder cette règle.
- Ne pas remettre de tâche horaire dans `vercel.json` : elle bloque les mises en ligne.
- Ne jamais afficher ni recopier le texte de la tâche horaire de la base : il contient un secret.
- La tâche nocturne de recalcul des coûts a été retirée volontairement : ne pas la recréer.
- La synchronisation Popina efface puis réécrit les lignes du jour : ne rien ajouter à la main dans `ventes_lignes`.
- Les lectures sont coupées à 1 000 lignes par la base : lire par pages ou passer par une fonction d'agrégat.
- Kezia n'a pas de couverts par service : ne pas calculer de ticket moyen midi ou soir pour Piccola Mia.
- La paie d'un mois n'est connue qu'un mois plus tard : un mois en cours ne se juge pas (état « incomplet »).
- Une correction de charge remplace le montant Pennylane dans toutes les pages qui passent par `chargesParMois.ts`.
- Tout nouvel écran avec des montants passe par `useVoirMontants` et, côté serveur, par `montantsAutorises`.
- La clôture et son contrôle de nuit ne concernent que Bello Mio (l'identifiant de la caisse est dans le code).

## Liens avec les autres domaines

- Carte et fiches techniques : le coût des plats vient des fiches ; `/api/ventes/marges` est aussi lue par la Carte.
- Achats, factures et stock : achats Pennylane sur l'accueil et le suivi des achats ; la variation de stock du
  Résultat vient des inventaires clôturés.
- Équipe et planning : heures, contrats, pourboires de la clôture qui comptent pour la paie, coût des équipes.
- Événementiel : `evenementiel_pennylane` est compté dans le CA de Piccola Mia.
- Réservations : la météo (`meteo_daily`) et les capacités de salle servent aux deux domaines.
- Tablette et accès : `/mon-tableau`, le tableau de l'équipe et la règle « pas de montants sur la tablette ».
- Paramètres : les réglages de ce domaine sont catalogués dans `src/lib/parametres.ts` (modules Finance et Objectifs).

## À vérifier (ce dont tu n'es pas sûr)

- Tâche horaire Popina : connue par `AUDIT.md`, un message de commit et un commentaire de `cronAuth.ts`. Je ne
  l'ai pas lue dans la base. `AUDIT.md` (29/09/2026) parle de trois tâches de base actives sans les nommer.
- Retrait de la tâche nocturne de recalcul des coûts : je n'en ai trouvé aucune trace dans le dépôt ni dans
  l'historique (seul l'arrêt de la purge nocturne des brouillons de fiches, le 10/12/2026, y figure). Elle vivait
  sans doute dans la base. La consigne est reportée telle qu'elle m'a été donnée.
- Aucune migration du dépôt ne crée `charges_mensuelles`, `charges_detail`, `objectifs`, `meteo_daily`,
  `articles_vente`, `v_ca_journalier`, `ventes_ca_periode` ni les fonctions `widget_*` : elles ont dû être créées
  directement dans la base. Un clone du dépôt ne les reproduirait pas.
- Routes sans appelant dans le code : `/api/pilotage/annual`, `/api/pilotage/costs`, `/api/ventes/import`,
  `/api/ventes/pdf`. L'import manuel `/api/kezia` n'a pas de bouton retrouvé non plus. À confirmer avant de les retirer.
- `/settings/finance` : la page écrit dans `etablissements` depuis le navigateur ; je n'ai pas vérifié où ses cibles servent encore.
- Les droits de chaque route n'ont pas été relus un par un : contrôle route par route à faire.
- Le commentaire de `/api/cron/popina-sync` dit « horaire » alors que `vercel.json` la lance une fois par jour.
- Le widget iPhone (`/api/widget/ca`) : je n'ai pas vérifié s'il sert encore.
- Paramètres cite « Objectifs de l'équipe (ancien écran) » : doublon possible avec Objectifs › Réglages.

## Vérifié dans la vraie base le 24/12/2026 (lecture seule, à la passation)

- Le dernier jour de ventes de Piccola Mia dans `v_ca_journalier` est le 21/11/2026 ; Bello Mio est à jour (22/12). L'arrivée des ventes Kezia est donc arrêtée depuis un mois.
- La tâche horaire de synchronisation de Popina existe côté base et est active (son contenu n'a pas été lu).
