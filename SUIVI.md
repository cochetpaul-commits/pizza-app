# SUIVI — état de l'appli au 23/12/2026

Écrit à la clôture de la longue discussion de départ, pour repartir avec une discussion par domaine.
Le détail de chaque domaine est dans `docs/domaines/`. Les demandes jamais terminées sont dans
`docs/DEMANDES-EN-ATTENTE.md`, les branches dans `docs/BRANCHES.md`.

## Comment ce document a été vérifié

- **Dans le code et l'historique** (2 302 commits) : pages, routes, tables, tâches planifiées, tests.
  Une relecture séparée par domaine.
- **Dans la vraie base, en lecture seule, le 23/12** : présence des tables et colonnes, dossiers de fichiers, tâches de la base.
- **Pas vérifié** : aucun écran n'a été ouvert depuis un vrai compte pour cette passation. « Marche » veut donc dire :
  le code est en production et ses tests passent, pas « essayé par quelqu'un ».
- Un point marqué **(à vérifier)** vient de la lecture du code, sans essai.

## Trois corrections par rapport à ce qu'on croyait

1. **L'appli tourne en Next.js 15, pas 16.** La montée de version n'a jamais été fusionnée. `AUDIT.md` signale des
   failles connues qui attendent cette montée.
2. **Une baisse de prix d'achat ne passe « à valider » qu'au-delà de 20 %.** En dessous, elle s'applique seule
   (règle du 23/09/2026). La phrase « l'appli ne baisse jamais un prix toute seule » était donc trop large.
3. **Les heures supplémentaires de la Paie ne sont pas lissées sur le mois.** Elles sont comptées semaine par semaine,
   comme dans l'export Combo. Seul l'écran Masse salariale lisse. À trancher avec le cabinet.

## À traiter en premier (toutes discussions confondues)

| # | Sujet | Risque concret | Domaine |
|---|---|---|---|
| 0 | **Les ventes de Piccola Mia n'arrivent plus depuis le 21/11/2026** (vérifié en base le 23/12). Il reste deux réglages à contrôler chez l'hébergeur, que seul Paul peut voir | Chiffre d'affaires de Piccola Mia vide sur la vue d'ensemble, marges et objectifs faux depuis un mois | Pilotage |
| 1 | Deux routes de l'assistant (`/api/claude`, `/api/claude/insights`) sans contrôle de rôle ni d'établissement. Vérifié. **Corrigé sur la branche `claude/affectionate-fermi-1lsc0x` le 25/12/2026, pas encore en ligne** | Tout compte connecté, même équipier, peut lire les ventes d'un établissement | Socle |
| 2 | PDF de devis et de factures clients sans contrôle de rôle. Vérifié. **Corrigé sur la branche `claude/affectionate-fermi-1lsc0x` le 25/12/2026, pas encore en ligne** | Tout compte connecté peut sortir un document avec les coordonnées d'un client | Événementiel |
| 3 | À la création d'un produit, des allergènes devinés d'après le nom étaient enregistrés (confirmé le 25/12/2026 : import de facture, récupération de produits, ajout à la main). **Corrigé, en ligne le 25/12/2026.** Restent 379 listes déjà en base, dont 363 sur des fiches créées par un import, impossibles à distinguer d'une saisie de Paul | Un produit dont le nom ne fait deviner qu'une partie des allergènes passe pour « vérifié » dans les fiches techniques | Produits |
| 4 | Le quiz calculait les allergènes à l'ancienne. **Corrigé, en ligne le 25/12/2026** : même calcul que la Carte | Reste : 75 plats sur 76 ont une fiche incomplète (produits sans allergènes renseignés), le quiz ne pose donc presque plus de question d'allergène tant que les produits ne sont pas renseignés | Cave et quiz |
| 5 | Corbeille des fiches : la fiche supprimée serait gardée sans ses ingrédients **(à vérifier)** | Une fiche supprimée par erreur ne serait pas récupérable en entier | Cuisine |
| 6 | Code tablette : un responsable peut viser un salarié d'un autre établissement. Vérifié. **Corrigé sur la branche `claude/affectionate-fermi-1lsc0x` le 25/12/2026, pas encore en ligne** | Changement du code d'une personne qui n'est pas de son équipe | Socle |
| 7 | Supprimer une réservation était permis à toute personne qui a le cahier. **Corrigé, en ligne le 24/12/2026** : managers et direction seulement, les autres ont « Annulé » | Aucune, à relire par la discussion Sécurité | Réservations |
| 8 | Les aperçus Vercel et les postes de développement utilisent la vraie base | Un essai « hors production » écrit dans les vraies données | Socle |
| 9 | Page Événements : les responsables la voient au menu mais seraient refusés **(à vérifier)** | Écran inutilisable pour eux | Événementiel |
| 10 | Fichier SILAE de Piccola Mia : libellés en clair chez Combo, codes dans l'appli | Fichier refusé par le cabinet à la première vraie paie | Planning et paie |
| 11 | Lot de sécurité « important » du contrôle du 22/12, jamais commencé : écritures ouvertes à tout compte connecté sur certaines tables, routes sans contrôle de rôle (21 fermées sur la branche `claude/affectionate-fermi-1lsc0x` le 25/12/2026, pas encore en ligne), mot de passe d'un portail fournisseur gardé en clair | Un équipier connecté peut faire plus que ce que son écran lui montre | Socle |

Échéance qui commande le reste : **Combo s'arrête en mars 2027.** Le planning et la paie doivent avoir fait une paie
complète en double avant.

## État par domaine

### 1. Cuisine : carte, fiches techniques, production, HACCP

**Marche**
- Carte (`/carte`) : touches de caisse, fiches techniques, préparations rangées par famille, vue équipe.
- Fiche technique unique (`/fiche/[id]`) pour pizzas, cuisine, cocktails ; les anciens écrans y renvoient.
- Coûts : « Recalculer les coûts » ne touche plus aux poids ; un poids saisi à la main est gardé.
- Allergènes : remontent par toutes les sous-préparations ; jamais « aucun » tant qu'un produit n'est pas renseigné.
- Pesée après cuisson facultative, avec le coût avant et après. Colonnes présentes en base, aucune pesée saisie à ce jour.
- Écran Produire, empâtements, catalogue privé (les anciens liens publics sont coupés).

**En cours**
- 176 fiches publiées sur 179 affichent « Allergènes à vérifier » : elles attendent que Paul complète les produits.
- Recettes de la carte d'hiver : plusieurs fiches attendent leur recette de la cuisine, leurs étapes ou leur produit pivot.

**Bugs et fragilités connus**
- Corbeille incomplète, confirmé le 25/12/2026 : la fiche supprimée depuis le formulaire y arrivait sans ses ingrédients. Corrigé et fusionné dans `main` le 25/12/2026 avec l'accord de Paul (essayé sur une base locale, pas encore dans l'appli). Les fiches déjà en corbeille sans ingrédients ne sont pas récupérables.
- L'enregistrement d'une fiche supprime puis réécrit ses lignes sans filet : une coupure au milieu peut la laisser vide **(à vérifier)**.
- Les PDF de fiches n'affichent aucun allergène ; d'anciennes routes PDF gardent l'ancien calcul mais ne sont plus appelées.
- Lecture plafonnée à 5 000 lignes de fiches pour les allergènes et le quiz.
- Deux fiches « Crème parmesan », dont une vide : laissées volontairement.
- Couleurs des catégories à trois endroits, pas un seul.
- HACCP : aucune migration ne décrit ses tables ; usage réel inconnu.

**Reste à faire, par priorité**
1. Vérifier et corriger la corbeille.
2. Ajouter « aucun allergène, vérifié » sur la fiche produit : vérifié le 25/12/2026, c'est impossible aujourd'hui (aucune case cochée enregistre « non renseigné » ; 1 325 produits actifs sur 1 704 non renseignés, aucun « vérifié, aucun »).
3. Mettre les allergènes dans le PDF de fiche, avec le calcul commun.
4. Retirer le code des anciens formulaires qui ne sert plus.

### 2. Produits, fournisseurs et factures d'achat

**Marche**
- Base produits (`/ingredients`), fiche produit en volet à droite depuis une fiche technique.
- Import de factures : 18 fournisseurs lus (l'ancien `CLAUDE.md` en annonçait 9), plus une lecture par IA en secours.
- Arrivée automatique des factures depuis Pennylane chaque matin ; contrôle des factures manquantes le lundi.
- Baisses de prix de plus de 20 % mises « à valider » ; compte rendu de ce qui a changé après chaque import.
- Produits désactivés hors des listes et des compteurs.

**En cours**
- Paul devait renvoyer des factures de la nouvelle carte pour recaler les bons de commande.

**Bugs et fragilités connus**
- Le moteur d'import et le rapprochement n'ont aucun test.
- Un fournisseur (cafés) n'a ni page ni route d'import manuel : il ne passe que par l'arrivée automatique.
- Droits incohérents : Achats réservé aux administrateurs dans la page, ouvert aux responsables dans la liste des accès ;
  plusieurs routes d'import ne vérifient que la connexion **(à vérifier)**.
- Cinq tables sans fichier de migration dans le dépôt.
- Le contrôle « facture dans le Drive mais absente de Pennylane » est écrit « à brancher ».

**Reste à faire**
1. Règle des baisses de prix : **tranché par Paul le 25/12/2026, le seuil de 20 % est gardé.** Reste à passer en revue les 100 baisses en attente dans Lignes en attente (la plus ancienne du 03/10/2026 ; 14 décidées depuis octobre).
2. Allergènes à la création d'un produit (priorité 3) : code corrigé, en ligne le 25/12/2026. Liste des 379 listes déjà en base : `docs/allergenes-en-base-2026-12-25.md`. Paul a choisi de remettre à « non renseigné » les 93 cas faux ou incomplets seulement : script `20261230100000_allergenes_devines_remis_a_verifier.sql` prêt, essayé en local, **pas lancé**. Reste à traiter ces 93 listes (changement de la vraie base : discussion Sécurité, sauvegarde, accord de Paul).
   Fiche produit : case « Vérifié sur l'étiquette : aucun allergène », pastille d'état et rappel des allergènes devinés d'après le nom. **Prêt sur la branche `claude/adoring-fermat-bc52u5` le 25/12/2026, pas encore en ligne.** Le classeur Excel écrit « aucun » pour une liste vide.
3. Tests sur le moteur d'import.
4. Ménage du code mort (ancien import par e-mail, anciens analyseurs).

### 3. Commandes fournisseurs, stock et inventaire

**Marche**
- Commande classique avec tri (par rayon, les plus commandés, alphabétique) et bon de commande simplifié pour l'équipe.
- Produits désactivés absents de tous les écrans de commande et de la proposition de commande.
- Un article se retire du bon simplifié sans être supprimé.
- Envoi par e-mail seulement sur appui du bouton ; garde-fou hors production.
- Inventaire, synchronisation du stock chaque matin.

**Bugs et fragilités connus**
- Parcours réel d'une commande : brouillon, (validée), envoyée, reçue. L'ancien `CLAUDE.md` en décrivait un autre.
- Les conditionnements se règlent sur la fiche produit, pas sur l'article du bon.
- Franco en bouteilles : pas de blocage côté serveur trouvé **(à vérifier)**.
- Droits des routes du stock : vérifié le 25/12/2026, quatre routes trop ouvertes (doses, recalcul des sorties,
  ajustement manuel, prix dans la proposition de commande). Correction prête sur la branche
  `claude/optimistic-fermi-xytu27`, **pas en ligne** : à relire par la discussion Sécurité, puis accord de Paul.
- Deux modes d'inventaire coexistent ; on ne sait pas lequel sert.
- Le garde-fou d'envoi ne couvre pas le partage par messagerie.

**Reste à faire**
1. Relire les bons de commande avec les factures de la nouvelle carte (servie depuis le 17/12/2026). Fait le 25/12 pour
   Maël à Bello Mio (facture du 18/12) : trois articles remis sur le bon (brocoli, pois gourmand, jambon rôti entier),
   appliqué en base le 25/12 après sauvegarde. Reste : Piccola Mia, Pomona / Terre Azur, Metro, Carniato, Cozigou
   (aucune facture depuis le 17/12 dans la base), l'huile pimentée Maël sans fiche, 14 articles du bon Maël plus achetés.
2. Vérifier les droits des routes du stock.
3. Choisir un seul mode d'inventaire.

### 4. Réservations et clients

**Marche** (construit le 23/12/2026 par d'autres sessions ; je le connais par le code seulement)
- Cahier de réservations de Bello Mio, plans de salle, groupes de tables, jardin selon la saison et la pluie.
- Réservation en ligne et page de suivi du client, fermées par défaut.
- Messages au client, proposition d'un nouvel horaire, rappel de la veille.
- Fichier clients, import depuis Zenchef, fiche client modifiable.
- En base : tables présentes, 2 réservations et 1 fiche client. Le cahier n'est donc pas encore en service réel.

**En cours**
- Branche `claude/eloquent-brahmagupta-913xee` (25/12/2026), pas en ligne : « Qui appelle » avec Ubefone, page d'une réservation à quatre onglets, historique. Migrations `20261228100000`, `20261228120000` et `20261228140000` préparées, aucune appliquée.
- Fusionné dans `main` le 25/12/2026 sur demande de Paul (branche `claude/bold-babbage-hxekuh`) : « Qui appelle » avec Ubefone, page d'une réservation, historique, information des clients, durée de conservation, effacement d'un client, notification d'un appel application fermée. Migration des appels `20261228120000` appliquée le même jour, **sans sauvegarde préalable ni relecture de la Sécurité, à la demande de Paul** : sauvegarde et relecture restent à faire. Migrations `20261228100000` et `20261228140000` toujours pas appliquées (le code tolère leur absence). Bandeau d'appel vu par Paul sur son iPad en production le 25/12/2026 (bouton « Essayer »). Pas encore vérifiés : la notification application fermée, un vrai appel Ubefone. Le même soir, en ligne et jugés bons par Paul sur l'iPad : le glissement d'une ligne vers la gauche comme vers la droite, et la barre du haut descendue de 32 px sur iPad installé (iPadOS floute le haut de l'écran, une page web ne peut pas l'empêcher ; `.ios-installe` dans `globals.css`).
- Mise en service : ouverture de la réservation en ligne, pose sur le site, import du fichier Zenchef. Aucun n'est confirmé.

**Bugs et fragilités connus**
- Sans l'adresse du site réglée dans Vercel : ni lien de suivi, ni rappel, ni proposition d'horaire **(réglage non vérifié)**.
- En ligne aujourd'hui : aucune durée de conservation ni purge des données clients, aucune mention d'information sur la page publique. Écrit sur la branche `claude/bold-babbage-hxekuh`, pas fusionné ; la société et l'adresse de contact restent à saisir par Paul, et l'effacement automatique est éteint tant qu'il ne l'allume pas.
- Les sauvegardes gardent ce qui a été effacé (clients et numéros des appels) aussi longtemps qu'elles sont gardées : durée à fixer par Paul.
- Une adresse de contact et une adresse d'expéditeur sont écrites dans le code.
- L'ancienne table `clients` (événementiel) est lue depuis le navigateur et lisible par tout compte connecté **(à vérifier)**.
- Trois migrations sont datées des 24 et 25/12 alors qu'elles ont été faites le 23.

**Reste à faire**
1. Avant d'ouvrir au public : relecture Sécurité de la branche `claude/bold-babbage-hxekuh`, accord de Paul, puis dans Réglages, « Fichier clients » : société, adresse de contact, durée (3 ans proposés), effacement automatique. Le texte d'information est à faire relire par Paul. Ajouter le traitement au registre de l'entreprise (hors dépôt).
   Un vrai appel Ubefone reste à relever avant de brancher le téléphone.
2. Vérifier les réglages dans Vercel, puis un essai complet de bout en bout.
3. Carte de fidélité : voir le domaine 10, projet à part.

### 5. Planning, équipe et paie

**Marche**
- Planning par semaine, par jour (frise à étirer) et par mois ; publication et dépublication par équipe, sur plusieurs semaines.
- Shifts favoris, semaines favorites, glisser pour déplacer ou dupliquer, notes du jour, budget de la semaine, alertes légales.
- Congés : demandes, soldes, vue annuelle. Indisponibilités, échanges de shifts, shifts à pourvoir, pointage sur tablette.
- Paie en onglets (heures, absences, autres éléments, pourboires, repos compensateurs), export SILAE, export comptable
  au format Combo (69 colonnes pour Bello Mio, 70 pour Piccola Mia).
- Heures supplémentaires : Bello Mio 10, 20, 50 % ; Piccola Mia 25 puis 50 %.
- Conseil d'effectif d'après les couverts (utile pour Bello Mio seulement).
- Journal d'activité, chefs d'équipe limités à leurs équipes.

**En cours**
- Repos compensateur : en ligne, table vide. Attend le premier solde de départ et la comparaison avec Combo
  (l'appli crédite 1 h 15 pour une heure à 25 % : règle non confirmée).
- Comparaison des exports avec Combo, période par période.

**Bugs et fragilités connus**
- Fichier SILAE de Piccola Mia non calé (priorité 10).
- Paie non lissée sur le mois (correction 3).
- Colonnes nuit et coupure de l'export de Piccola Mia vides.
- Notifications sur téléphone : 3 abonnements en base, jamais essayées sur un vrai téléphone.
- Congés : la page accepte les équipiers, la liste des accès la réserve aux responsables.
- Une route du registre du personnel lit toutes les colonnes des salariés côté serveur : à relire.
- Restes de l'ancien module et de Combo dans le code.
- Rien de ce qui a été livré le 23/12 n'a été essayé depuis un vrai compte.

**Reste à faire, par priorité**
0. Lancer l'audit de Combo avec le brief `docs/briefs/BRIEF-AUDIT-COMBO.md` (paramètres des deux établissements, quatre vues du planning), puis régler l'appli d'après le rapport. Demande du 25/12 : un seul bouton de vue Jour, Semaine, Mois, Étiquettes.
1. Caler le fichier SILAE de Piccola Mia avec le cabinet.
2. Une paie complète en double avec Combo (janvier), écart par écart.
3. Verrouillage des périodes de paie (nouvelle table : accord nécessaire).
4. Essai des notifications sur un vrai téléphone.
5. Majorations de nuit et coupures pour Piccola Mia.
6. Génération des contrats, alertes de fin de contrat, rôle comptable.
7. Ménage de l'ancien module.

### 6. Pilotage, ventes et finances

**Marche**
- Accueil en vue d'ensemble, par restaurant et pour le groupe.
- Analyse : chiffre d'affaires, couverts, plats, marge, charges, dépenses, masse salariale, simulations.
- Résultat sur l'exercice du 1er octobre au 30 septembre, avec dates libres. Charges saisies en hors taxe ou TTC.
- Objectifs, clôture de caisse et contrôle de nuit, ventes.
- Popina, Kezia et Pennylane sont seulement lus.

**Bugs et fragilités connus**
- Ventes de Piccola Mia arrêtées au 21/11/2026 (priorité 0).
- Les repères par type d'activité sont sur la page Charges, pas dans le simulateur comme demandé.
- Deux façons d'estimer le coût de l'équipe : taux horaire moyen au planning, contrats plus 42 % sur Masse salariale.
- L'accueil des administrateurs fait un double saut de page.
- Huit tables ou vues et plusieurs fonctions créées directement en base, absentes du dépôt.
- Cinq routes et deux fichiers sans appelant trouvé.
- Popina est synchronisé chaque heure par une tâche de la base (active), en plus de la tâche du matin.

**Reste à faire**
0. Remettre en route l'arrivée des ventes de Piccola Mia.
1. Un seul calcul du coût de l'équipe, partagé par le planning et la masse salariale.
2. Repères d'activité dans le simulateur.
3. Écrire dans le dépôt les tables créées en direct.
4. Ménage des routes mortes.

### 7. Cave, accords mets et vins, quiz

**Marche**
- Cave, livret des vins, accords de la carte d'hiver au verre et à la bouteille, rupture avec vin de remplacement.
- Grille de tarifs, quiz et entraînement de l'équipe.
- Anciens accords archivés, jamais supprimés par la migration.

**Bugs et fragilités connus**
- Allergènes du quiz : branchés sur le calcul commun, en ligne le 25/12/2026. Presque aucune question d'allergène tant que les produits ne sont pas renseignés (297 produits de fiches sans information).
- L'écran supprime réellement un accord : la règle « on archive » n'est tenue que par la migration.
- Le réglage de la grille des vins est lu mais aucun écran ne l'écrit.
- `/recettes/vin/[id]` est un ancien écran sans garde d'accès, sans lien avec la Cave.

**Reste à faire**
1. Renseigner les allergènes des produits utilisés dans les fiches (Paul, avec les étiquettes) pour que le quiz repose des questions d'allergènes.
2. Relier chaque vin de la carte à son produit (décidé par Paul le 25/12/2026). Fait pour 23 vins le 25/12/2026 (`supabase/migrations/20261230100000_cave_vins_liaison_produit.sql`, relu « bon » par la discussion Sécurité, appliqué sans sauvegarde à la demande expresse de Paul ; retour arrière prêt). 38 vins sur 56 sont maintenant reliés directement. Restent 18 vins en attente de ses réponses (6 liaisons douteuses, 7 produits en double ou désactivés, 5 sans produit).
3. Passage de synchronisation avec Popina pour la nouvelle carte, annoncé et pas fait.

### 8. Événementiel, devis et factures clients

**Marche**
- Calendrier et fiches d'événement (`/evenements`), documents ouverts par lien temporaire.
- « Devis et factures » lus dans Pennylane chaque matin (`/evenementiel`), repris dans le chiffre d'affaires de Piccola Mia.

**Bugs et fragilités connus**
- Accès des responsables à la page Événements (priorité 9) et PDF sans contrôle de rôle (priorité 2).
- Les anciens écrans de saisie de devis et de factures restent au menu de Piccola Mia sans être reliés à rien.
- Deux fonctions de la base sans fichier de migration ; deux noms acceptés pour une même clé, dont un mal orthographié.

**Reste à faire**
1. Corriger les deux points d'accès.
2. Retirer ou cacher les anciens écrans de devis et de factures.

### 9. Socle : comptes, accès, sécurité, paramètres, tablette

**Marche**
- Trois rôles, treize permissions, une page non déclarée est refusée.
- Mode tablette par code, sans aucun montant.
- Sécurité de décembre appliquée en base : aucune table sans règles d'accès (136 sur 136), aucune règle ouverte à tous,
  8 fonctions encore appelables sans connexion (voulu), dossiers du catalogue et des événements privés.
- Paramètres rangés par module ; charte visuelle unique.

**Bugs et fragilités connus**
- Priorités 1, 6 et 8.
- 110 tables gardent un droit de lecture pour les visiteurs ; elles ne tiennent que par leurs règles d'accès.
  Aucune règle ouverte trouvée, mais c'est une seule barrière au lieu de deux.
- Quatre dossiers de photos encore publics (`ingredients`, `recipe-images`, `pizzas`, `pizza-photos`) ; les deux derniers ne servent plus.
- Historique des migrations : 180 entrées en base, 218 fichiers dans le dépôt. Ne jamais lancer `supabase db push`.
- Le crochet avant envoi ne lance pas les tests et doit être activé sur chaque poste.
- Un seul test sur les accès (`gardesRoutes.test.ts`, sur la branche du 25/12) : il vérifie que chaque route porte un contrôle, pas que le contrôle est le bon.

**Reste à faire**
1. Fermer les routes sans contrôle de rôle : fait sur la branche `claude/affectionate-fermi-1lsc0x` (25/12/2026), à montrer à Paul puis à fusionner. Reste à relire le contrôle propre des routes de congés, planning, clôture et réservations.
2. Retirer le droit de lecture des visiteurs sur les tables (migration à préparer et tester en local, accord nécessaire).
3. Une base d'essai séparée pour les aperçus.
4. Montée en Next.js 16.
5. Ménage des 42 branches fusionnées (accord nécessaire).

### 10. Carte de fidélité de Piccola Mia (projet à part)

Ce n'est pas un morceau de cette appli : la carte de fidélité a son propre site et sa propre base.
**Lancement visé : le 1er janvier 2027.** Elle a sa propre discussion.

**Ce que je sais, et d'où**
- Précision de Paul à la passation : projet séparé, lancement visé le 1er janvier.
- Dans ce dépôt : rien dans la branche principale. La branche `fidelite-clients` (27/11/2026, non fusionnée)
  ajoute seulement une page de lecture pour Piccola Mia, qui lit la base de la fidélité et attend trois réglages chez l'hébergeur.
- Dans les demandes en attente : un durcissement proposé le 22/12 (durée de session, limite des inscriptions), jamais tranché.

**Ce que je n'ai pas vérifié**
- Le code, la base et l'état du site de la fidélité : je n'y ai pas eu accès pour cette passation.
- Si le contrôle de sécurité demandé le 22/12 sur sa base a été mené jusqu'au bout.

**Reste à faire, par priorité**
1. Avant le lancement : contrôle des accès de sa base, avec la discussion Sécurité.
2. Trancher le durcissement proposé le 22/12.
3. Décider si l'appli doit afficher la fidélité (branche `fidelite-clients`) ou si elle reste entièrement à part.

## Ce que Paul devait vérifier et dont je n'ai pas le retour

La liste complète (25 points) est à la fin de `docs/DEMANDES-EN-ATTENTE.md`. Les plus récents :

- Pourboires : mêmes parts qu'avant sur l'écran Pourboires.
- Export comptable de novembre (Bello Mio) et du 1er au 11 décembre (Piccola Mia), comparés à Combo.
- Conseil d'effectif : chiffres réalistes ou non.
- Frise du jour, publication sur plusieurs semaines, nouvelles cases et cartes du planning : premier essai réel.
- Vue annuelle des congés autour de Noël.
- Notifications sur un vrai téléphone.

## Découpage proposé pour les prochaines discussions

| Discussion | Fiche à lire en ouvrant | Pourquoi à part |
|---|---|---|
| 1. Cuisine et carte | `1-cuisine-carte-fiches.md` | Règles sensibles : poids et allergènes |
| 2. Produits et factures | `2-produits-fournisseurs-factures.md` | Prix d'achat, imports |
| 3. Commandes et stock | `3-commandes-stock-inventaire.md` | Usage quotidien de l'équipe |
| 4. Réservations et clients | `4-reservations-clients.md` | Données de clients, page publique |
| 5. Planning et paie | `5-planning-rh-paie.md` | Échéance de mars 2027, données de salariés |
| 6. Pilotage et finances | `6-pilotage-finances.md` | Lecture de Popina, Kezia, Pennylane |
| 7. Cave et quiz | `7-cave-quiz-salle.md` | Petit, saisonnier |
| 8. Événementiel | `8-evenementiel-devis.md` | Petit, Piccola Mia |
| 9. Sécurité et socle | `9-socle-acces-securite.md` | Coordonne tout changement d'accès ou de base |
| 10. Carte de fidélité | pas de fiche ici | Projet à part : site et base séparés, lancement visé le 1er janvier 2027 |

Les discussions 7 et 8 peuvent être réunies avec la 1 et la 6 si c'est trop : on tombe alors à huit.
**Règle : tout changement d'accès ou de base est coordonné par la discussion Sécurité (9), même s'il naît ailleurs.**
La discussion du domaine prépare et teste, la discussion Sécurité relit, Paul donne son accord.
La carte de fidélité (10) est un projet à part, avec son site et sa base : elle a sa propre discussion.
