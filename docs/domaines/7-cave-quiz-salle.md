# Cave, accords mets et vins, quiz de l'équipe de salle

## En une phrase

Les fiches des vins de Bello Mio (ce qu'on dit à table, prix, stock, rupture), les accords plat par plat avec la carte, le livret de formation et les quiz (vins, carte, quiz de la semaine) qui entraînent l'équipe de salle.

## Pages (tableau : adresse | à quoi elle sert | qui y a accès si tu l'as vérifié)

| Adresse | À quoi elle sert | Qui y a accès |
|---|---|---|
| `/cave` | Deux vues. « Service » : on coche ce que la table a pris, l'appli propose les vins avec l'argument à dire. « Cave » : liste par couleur, recherche, archive, fiche d'un vin en volet (édition, validation, rupture et remplaçant, accords, tarifs). `?vue=cave` ouvre directement la liste. | Droit « recettes » (`operations.recettes`). Modifier demande « Créer et modifier les recettes » ; les prix d'achat et la tuile « Tarifs à revoir » demandent « Voir les valeurs monétaires ». |
| `/cave/livret` | Livret de formation « Vini d'Italia » (texte fixe) ; le mémo de la carte et les accords y sont lus en direct dans la Cave. | Droit « recettes ». |
| `/cave/quiz` | Ancienne adresse du quiz vins : redirige vers `/quiz?theme=vins` depuis le 12/11/2026. | Redirection. |
| `/quiz` | Quiz carte, quiz vins, quiz de la semaine (une fois par personne et par semaine), classement du mois ; pour les responsables, suivi de l'équipe sur 90 jours et sujets les plus ratés. | Droit « recettes ». Le suivi de l'équipe : rôles `group_admin` et `manager` seulement. |
| `/recettes/vin/[id]` | Ancien écran (legacy) : formulaire `WineFormV2` qui écrit dans la table `wines`, sans rapport avec la table `vins` de la Cave. Aucun lien du menu n'y mène (seul le formulaire lui-même y renvoie). | Pas de garde `RequireRole` dans la page. |

Menu : « Cave » et « Quiz » sont dans la section Service, masqués pour Piccola Mia (`src/components/layout/SidebarNav.ts`). Dans Paramètres, le module « Cave » n'a qu'une tuile, qui renvoie vers `/cave` (`src/lib/parametres.ts`).

## Routes serveur (tableau : route | rôle)

| Route | Rôle |
|---|---|
| `GET /api/cave` | Vins de la carte (`?tous=1` : avec l'archive), leurs accords, les plats de la caisse (antipasti, pizze, cucina, dolci, sans plats enfants, contorni ni glaces), le stock théorique du produit relié. Avec « Voir les valeurs monétaires » : prix d'achat, coefficient, tarif conseillé par la grille et alertes. |
| `GET /api/cave?plat=NOM` | Les vins d'un plat et les conseils dans l'ordre (verre puis bouteille, remplaçant à la place d'un vin en rupture). Appelée par la Carte (`src/components/carte/Carte.tsx`, bloc « À boire avec »). |
| `PUT /api/cave` | Modifie une fiche vin (liste fermée de champs) ; `valider: true/false` valide ou remet « à valider ». Réservé à « Créer et modifier les recettes ». |
| `POST /api/cave` | Ajoute un accord (vin, plat, raison, type verre ou bouteille), source `main`. |
| `DELETE /api/cave?accord=ID` | Retire un accord. Attention : suppression réelle, sans passage par l'archive (voir Pièges). |
| `GET /api/quiz?theme=carte\|vins\|semaine&filtre=…` | Fabrique 10 questions depuis les fiches. Semaine : 6 questions carte et 4 vins, refus (409) si déjà joué cette semaine. |
| `GET /api/quiz?etat=1&mois=AAAA-MM` | Ma semaine, le classement du mois, et pour les responsables l'équipe sur 90 jours. |
| `POST /api/quiz` | Enregistre une série au nom de l'employé (code tablette) ou du compte ; le score est recalculé côté serveur. |

Toutes ces routes passent par la clé de service (`supabaseAdmin`) après contrôle de l'établissement (`getEtablissement`). Aucune lecture directe des tables depuis le navigateur.

## Tables et fonctions de la base (tableau : nom | rôle | lue/écrite par)

| Nom | Rôle | Lue / écrite par |
|---|---|---|
| `vins` | Une fiche par vin : identité, profil, œil-nez-bouche, pitch, astuce, `statut` (`a_valider`, `valide`, `archive`), `sur_carte`, `carte_popina` (nom de la touche de caisse), `ingredient_id` (produit de la base, facultatif), `prix` et `prix_fixe` (`{ b, v, d, m }` : bouteille, verre, pichet 50 cl, magnum), `en_rupture`, `remplacant_id`. | Lue par `/api/cave` et `/api/quiz` ; écrite par `PUT /api/cave` et par les migrations. |
| `vins_accords` | Un accord = un vin, un plat (`plat_nom`, `plat_popina_id` si la touche existe), une `raison`, un `ordre`, une `source` (`main`, `hiver27`, `inverno27`), un `type` (`verre` ou `bouteille`). | Lue par `/api/cave` et `/api/quiz` ; écrite par `POST`/`DELETE /api/cave` et les migrations. |
| `vins_accords_archives` | Accords retirés au changement de carte, gardés pour pouvoir les remettre (même forme, plus `archive_le`). Réservée à la clé de service. | Écrite par la migration du 21/12/2026. Aucun code de l'appli ne la lit. |
| `vins_sauvegarde_20261221` | Copie de `vins` prise avant la mise à jour Inverno 27. Accès fermé. | Créée par la migration ; jamais lue par l'appli. |
| `quiz_sessions` | Une ligne par série jouée : personne, thème, filtre, score, questions et réponses. | `/api/quiz` seulement. |
| `etablissement_params` (clé `grille_vins`) | Réglage facultatif qui remplace la grille de tarifs par défaut. | Lue par `/api/cave`. Aucun écran ne l'écrit (voir À vérifier). |
| `popina_products` | Touches de caisse : plats proposés aux accords, touches `VINI` pour retrouver le produit d'un vin. | Lecture seule ici. |
| `ingredients`, `supplier_offers` | Prix d'achat du produit relié (dernière offre active, sinon prix de la fiche produit). | Lecture seule ici. |
| `kitchen_recipes`, `kitchen_recipe_lines` | Composition et allergènes des plats pour le quiz carte. | Lecture seule ici. |
| `wines` | Table de l'ancien écran `/recettes/vin/[id]` (legacy). | `WineFormV2` depuis le navigateur. |

Aucune fonction SQL (`rpc`) propre à ce domaine. Le stock vient de `calculerStock` (`src/lib/stock/calculStock.ts`).

Migrations : `20261027120000_cave_vins.sql`, `20261105180000_quiz_vins.sql`, `20261208100000_vins_prix_fixe.sql`, `20261217150000_vins_accords_archives.sql`, `20261221100000_cave_inverno27.sql`, `20261223220000_rangement_droits.sql` (droits de l'archive).

## Tâches automatiques

Aucune. Rien dans `vercel.json` ni dans `src/app/api/cron` ne concerne la Cave ou les quiz. Le quiz de la semaine « rouvre le lundi » par simple calcul de date (heure de Paris), sans tâche planifiée.

## Fichiers clés (bibliothèques de règles, composants principaux, tests)

- `src/lib/cave/accords.ts` : règles pures des accords. `conseilsDuPlat` (verre d'abord, puis bouteille, remplaçant si rupture), `platsDuVin`, `vinsAuVerre`, `prixDuConseil`, `REGLE_PIZZE` (phrase fixe sur les pizzas, écrite en dur), `ORDRE_ANCIENNE_CARTE = 10`.
- `src/lib/cave/grilleTarifs.ts` : grille de tarifs. Prix conseillé de la bouteille par points d'ancrage (achat HT vers prix carte TTC), plancher, verre, pichet, formats autres que 75 cl ; `analyserTarif` rend les alertes `sans_achat`, `achat_ancien` (plus de six mois), `ecart` (plus de 10 %), `hors_prix_fixe`.
- `src/lib/cave/horsAccords.ts` : touches de caisse sans accord (pâtes enfants, contorni, glaces), reconnues à leur nom. Aussi utilisée par `src/app/api/ventes/stats/route.ts`.
- `src/lib/quizVins.ts` : fabrication des questions vins, score, résumé de l'équipe.
- `src/lib/quizCarte.ts` : questions sur la carte, noms d'ingrédients rendus lisibles (table `ALIAS` écrite à la main), classement du mois, calcul du lundi et du jour à Paris.
- `src/lib/livretVins.ts` : texte du livret et glossaire.
- `src/components/cave/Cave.tsx`, `src/components/cave/LivretVins.tsx`, `src/components/quiz/Quiz.tsx`.
- `src/app/api/cave/route.ts`, `src/app/api/quiz/route.ts`.
- Tests (`src/lib/__tests__`) : `caveAccords.test.ts`, `caveHorsAccords.test.ts`, `grilleTarifsVins.test.ts`, `quizVins.test.ts`, `quizCarte.test.ts`.

## Décisions prises et pourquoi (liste datée quand la date est connue)

- 27/10/2026 : création de la Cave (phase 1). Fiches vin pour la salle, accords avec la carte, écran Service. Une fiche passe par « à valider » avant d'être « validée ».
- 29/10/2026 : les plats enfants, contorni et glaces sont écartés des accords, par leur nom, car la caisse ne renseigne pas de sous-catégorie et ces plats n'appellent pas de vin.
- 05/11/2026 : quiz vins. Les questions sont fabriquées depuis les fiches, rien à saisir ; chaque série est enregistrée au nom de la personne.
- 12/11/2026 : livret « Vini d'Italia » intégré. Les vins sortis de la carte ne sont plus donnés en exemple ; le mémo et les accords sont lus en direct pour rester à jour.
- 12/11/2026 : menu « Quiz » à part, quiz carte, quiz de la semaine et classement du mois (contrôle hebdomadaire avec récompense en fin de mois). `/cave/quiz` redirige.
- 12/11/2026 : plus aucune question de prix dans les quiz, à la demande du gérant : ce qui compte, c'est la composition, les accords et les allergènes. Pour les allergènes, la bonne réponse est toujours un allergène présent sur la fiche ; on ne demande jamais « quel plat proposer à un allergique », car une fiche incomplète ferait enseigner qu'un plat est sûr. Une pizza porte le gluten de sa pâte, qui n'est pas une ligne de sa fiche.
- 08/12/2026 : grille de tarifs des vins (carte Hiver 27). Prix conseillé calculé depuis le dernier prix d'achat ; `prix_fixe` prime sur la grille (champagnes, grands vins, Vin Santo). Réservé à ceux qui voient les montants. La caisse n'est pas modifiée : c'est un outil de contrôle.
- 17/12/2026 : table `vins_accords_archives` ; le quiz vins ne pose que les accords de la carte du moment ; une fiche publiée entre dans le quiz carte sans attendre sa touche de caisse.
- 21/12/2026 : carte Inverno 27 (hiver 2026-2027). Accords refaits plat par plat, typés verre ou bouteille (source `inverno27`). Les accords de la carte précédente (source `hiver27`) sont déplacés dans `vins_accords_archives`, pas perdus. Colonnes `en_rupture` et `remplacant_id` : le remplaçant est conseillé à la place du vin en rupture. Une copie de `vins` est gardée avant la mise à jour. Aucun produit ni prix d'achat n'est touché.
- 21/12/2026 : neuf vins absents de la carte finale sont archivés à la demande du gérant (`sur_carte = false`, `statut = 'archive'`) ; les fiches restent.
- 21/12/2026 : la « fiche salle » imprimable des accords, livrée le matin, est retirée le jour même à la demande du gérant (déjà imprimée par ailleurs). La page `/cave/fiche-salle` et `FicheSalle.tsx` sont supprimés et aucun lien n'y mène plus sur la branche principale.
- 25/12/2026 : le quiz carte passe sur le calcul commun des allergènes (celui de la Carte et du formulaire). Toutes les sous-préparations sont suivies ; un produit sans allergènes renseignés rend la fiche incomplète. Sur une fiche incomplète, plus de question « quel allergène dans ce plat », et la fiche n'est jamais proposée comme plat « sans » un allergène ; l'explication dit « Allergènes connus : … Allergènes à vérifier avec la cuisine ». Les lignes de fiches sont lues par pages de 1 000. En ligne le 25/12/2026 avec l'accord de Paul.
- 25/12/2026 : Paul décide de relier chaque vin de la carte directement à son produit (`ingredient_id`), pour ne plus dépendre du nom de la touche de caisse. Premier lot de 23 vins préparé dans `20261230100000_cave_vins_liaison_produit.sql` (écrit seulement si la colonne est vide, produit identique à celui que la touche donnait)  : relu « bon » par la discussion Sécurité, appliqué à la vraie base le 25/12/2026 sans sauvegarde, à la demande expresse de Paul (« Applique sans sauvegarde ») ; le retour arrière remet l'état d'avant, qui était « colonne vide » pour les 23. 38 vins sur 56 reliés directement.
- Règle de travail : pour la Cave, on ne modifie pas la base des produits fournisseurs ; on archive, on ne supprime pas.

## Pièges à éviter

- Allergènes du quiz carte : ils viennent du calcul commun `src/lib/fiche/allergenesFiche.ts` (depuis le 25/12/2026, voir Décisions). Ne pas réécrire un calcul à part dans la route. Une mauvaise réponse dit « cet allergène n'y est pas » : elle ne doit jamais venir d'une fiche incomplète ni d'un allergène « à vérifier » (`peutContenir` dans `quizCarte.ts`).
- Au 25/12/2026, 75 plats sur 76 ont une fiche incomplète (297 des 408 produits utilisés dans les fiches n'ont pas leurs allergènes renseignés). Tant que les produits ne sont pas renseignés, le quiz ne pose donc presque aucune question d'allergène ; les allergènes connus restent rappelés dans l'explication, avec la mention « à vérifier avec la cuisine ».
- `DELETE /api/cave?accord=` supprime vraiment la ligne. L'archivage n'existe que dans la migration du changement de carte. La règle « on archive, on ne supprime pas » n'est donc pas garantie par l'écran.
- `ORDRE_ANCIENNE_CARTE = 10` est défini deux fois (`accords.ts` et la route du quiz). Le mécanisme « anciens accords gardés derrière, ordre 10 et plus » date du 17/12 ; depuis le 21/12 les anciens accords sont partis en archive. Les deux mécanismes coexistent dans le code.
- La migration Inverno 27 retrouve les vins par leur nom et les plats par le nom de la touche de caisse. Renommer un vin ou une touche peut casser une liaison ; les neuf vins archivés le sont par identifiant.
- Le produit d'un vin vient de `ingredient_id`, sinon de la touche de caisse dont le nom est égal à `carte_popina`. Sans l'un ni l'autre : pas de stock, pas de prix d'achat, alerte `sans_achat`.
- Le prix d'achat retenu est la dernière offre active de l'établissement ; une offre au carton est divisée par le nombre de bouteilles. Une offre dans une autre unité est ignorée.
- `REGLE_PIZZE` cite trois vins en dur dans le code : à corriger à la main si la carte change.
- Le livret est un texte fixe (édition Estate 26) : un changement de carte demande une relecture à la main.
- Les questions enregistrées gardent les noms `vin_id` et `vin_nom` même pour un plat : ne pas les renommer, les anciennes séries deviendraient illisibles.
- `/recettes/vin/[id]` et la table `wines` ne sont pas la Cave. Ne pas les confondre ni les modifier (legacy).
- Le quiz de la semaine ne se joue qu'une fois : le contrôle est fait à la lecture des questions et à l'enregistrement. Une série commencée puis abandonnée n'est pas enregistrée, la personne peut donc relancer.
- Les questions sont tirées au hasard à chaque appel ; il faut au moins quatre fiches dans la sélection, sinon la route répond « pas assez de fiches ».
- Les prix d'achat et la marge ne sortent de `/api/cave` qu'avec « Voir les valeurs monétaires » : ne pas ajouter ces champs à la réponse commune.
- La Cave et les quiz sont pensés pour Bello Mio : les tables `vins` et `vins_accords` n'ont pas de colonne d'établissement.

## Liens avec les autres domaines

- Carte et fiches techniques : la Carte affiche « À boire avec » en appelant `/api/cave?plat=` ; le quiz carte lit les fiches publiées, leurs lignes et les allergènes des produits.
- Caisse (Popina) : plats proposés aux accords, touches des vins.
- Base produits et fournisseurs : `ingredient_id`, prix d'achat, offres. Lecture seule depuis la Cave ; lien « Voir le produit » vers `/ingredients?edit=…`.
- Stock et inventaire : bouteilles en cave par `calculerStock`.
- Ventes : `estHorsAccords` sert aussi aux statistiques de ventes.
- Équipe et tablette : les séries de quiz sont rattachées à l'employé par le code tablette (`src/lib/tablette/acteur.ts`).
- Droits : `src/lib/rbac.ts` (`/cave` et `/quiz` sous `operations.recettes`), `src/lib/permissions.ts`.
- Paramètres : module « Cave » de `src/lib/parametres.ts`.

## À vérifier (ce dont tu n'es pas sûr)

- Liaison vin et produit systématique : question du gérant restée ouverte, reposée à Paul le 25/12/2026 avec les chiffres ci-dessous. Rien dans le code ne l'impose ; `ingredient_id` reste facultatif.
- Les migrations de la Cave ont-elles toutes été appliquées en production ? Non vérifié (base non consultée).
- État réel des données, lu en base le 25/12/2026 : 56 vins à la carte, dont 27 encore « à valider », aucun en rupture ; 15 reliés directement à un produit, 29 retrouvés par le nom de la touche de caisse, 12 sans produit (dont 9 sans touche de caisse non plus) ; 66 fiches hors carte.
- Réglage `grille_vins` : aucun écran ne l'écrit. S'il existe en base, il a été posé à la main ; sinon la grille par défaut du code s'applique.
- La branche `claude/accords-cave-inverno27` existe encore sur le dépôt distant et contient toujours la fiche salle ; son contenu utile est dans la branche principale. À classer « fusionnée par reprise », sans la supprimer.
- La table `vins_sauvegarde_20261221` peut-elle être supprimée un jour ? Décision du gérant, rien n'est prévu.
- La page `/recettes/vin/[id]` n'a pas de garde de rôle dans son fichier ; je n'ai pas vérifié si un autre mécanisme la protège, ni si la table `wines` contient encore des données utiles.
- Récompense du classement du mois : évoquée dans l'historique, rien dans le code ne la gère.
