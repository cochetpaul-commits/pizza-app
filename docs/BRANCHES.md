# Branches du dépôt

Relevé du 23/12/2026, fait sur l'historique complet (2 302 commits depuis le 25/12/2025).
52 branches distantes en comptant `main` et `claude/passation`. Rien n'a été supprimé.

Méthode : pour chaque branche, nombre de commits absents de `main` (`git rev-list main..branche`)
et nombre de commits dont le contenu n'a pas été repris autrement (`git cherry`).
« Fusionnée » veut dire : tout son contenu est dans `main`.

## En cours

| Branche | Date | Contenu |
|---|---|---|
| `claude/eloquent-brahmagupta-913xee` | 25/12/2026 | Module Réservations. Ouvre la route `POST /api/public/appels` (Ubefone) et attend trois migrations : relecture Sécurité, sauvegarde et migrations avant la fusion. |
| `claude/bold-babbage-hxekuh` | 25/12/2026 | Part de `claude/eloquent-brahmagupta-913xee` et la contient. Corrections de la relecture des appels Ubefone ; information des clients, durée de conservation, effacement d'un client. Aucune migration nouvelle ; notification d'un appel application fermée ; routes `GET /api/reservations/conservation`, `DELETE /api/reservations/clients` et `POST /api/reservations/appels/appareil` à relire par la discussion Sécurité avant fusion. |
| `claude/passation` | 23/12/2026 | Cette passation : `CLAUDE.md`, `SUIVI.md`, `docs/`. Aucun code. |

## Pas fusionnées : une décision à prendre

| Branche | Date | Contenu | Avis |
|---|---|---|---|
| `chore/next-16-upgrade` | 23/11/2026 | Montée de Next.js 15 à 16 (5 commits, 22 fichiers) | Jamais fusionnée : l'appli tourne en Next.js 15.5, alors que l'ancien `CLAUDE.md` annonçait 16. À reprendre de zéro le jour venu, la branche a 255 commits de retard. |
| `fidelite-clients` | 27/11/2026 | Programme de fidélité de Piccola Mia, en lecture seule (6 fichiers) | La carte de fidélité est un projet à part (site et base séparés, lancement visé le 1er janvier 2027) ; cette branche n'ajoute qu'une page de lecture dans l'appli. Rien de la fidélité n'est dans `main`. Voir `docs/domaines/4-reservations-clients.md`. |
| `claude/blissful-dirac-4oenie` | 01/12/2026 | Script Drive des factures, version 4.7.0 (17 fichiers) | D'une autre session. À confirmer par son auteur : le script tourne peut-être déjà dans Drive sans être dans le dépôt. |
| `claude/outils-supabase-playwright` | 21/12/2026 | Outils de travail pour Claude (compétences Supabase, serveur Playwright), 44 fichiers | En attente. Aucun effet sur l'appli. À fusionner seulement si on veut ces outils dans le dépôt. |
| `claude/petit-bac-letter-emulator-b1u05o` | 17/09/2026 | Jeu « Petit bac » pour l'équipe (page et entrée de menu) | Jamais fusionnée. Abandonnée, sauf avis contraire. |

## Abandonnées (remplacées par autre chose)

| Branche | Date | Contenu | Pourquoi |
|---|---|---|---|
| `claude/pesee-cuisson` | 23/12/2026 | Pesée avec mention orange « poids cru (non pesé) » et liste « À peser » | Refusée par le gérant le 23/12 : les poids des fiches ne sont pas des erreurs. Remplacée par `claude/pesee-facultative`. |
| `wip/combo-ca-popina` | 25/09/2026 | Envoi du chiffre d'affaires de la veille à Combo | Combo est coupé de l'appli et s'arrête en mars 2027. |
| `claude/hr-module-planning-JWYSf` | 16/03/2026 | Premier module RH et planning (24 commits, 8 000 lignes), demande de fusion n° 3 encore ouverte sur GitHub | Remplacé par le planning construit en décembre 2026. La demande de fusion n° 3 peut être fermée. |

## Fusionnées : tout leur contenu est dans `main`

Décembre 2026, cette discussion :

| Branche | Sujet |
|---|---|
| `claude/planning-cartes-combo` | Cartes du planning sur téléphone et tablette |
| `claude/planning-cases-combo` | Cases de la grille du planning |
| `claude/repos-compensateur` | Compteur de repos compensateur |
| `claude/hs-restauration-rapide` | Heures supplémentaires de Piccola Mia à 25 % et 50 %, export comptable |
| `claude/conseil-effectif` | Conseil d'effectif d'après les couverts |
| `claude/paie-onglets-pourboires` | Paie en onglets, pourboires |
| `claude/planning-frise-jour` | Vue Jour en frise horaire |
| `claude/publication-par-equipe` | Publier ou dépublier plusieurs semaines |
| `claude/conges-vue-annuelle` | Vue annuelle des congés |
| `claude/allergenes-a-verifier` | Allergènes « à vérifier », jamais « aucun » |
| `claude/pesee-facultative` | Pesée après cuisson facultative |
| `claude/fermer-anciens-ecrans` | Anciens écrans cuisine, pizza et cocktail redirigés |
| `claude/couper-anciens-liens` | Boutons de cache du catalogue (retirés ensuite) |
| `claude/vider-cache-catalogue` | Premier bouton de cache (retiré ensuite) |
| `claude/ancien-formulaire-poids` | Protection du poids dans l'ancien formulaire |
| `claude/protection-poids` | « Recalculer les coûts » ne touche plus aux poids |
| `claude/carte-sans-ancien-module` | Carte : retrait du bloc « ancien module » |
| `claude/rangement-securite` | Corbeille des fiches, droits rangés |
| `claude/securite-acces-anonymes` | Accès sans connexion fermés |
| `claude/accords-cave-inverno27` | Accords mets et vins de la carte d'hiver (contenu repris dans `main`) |
| `claude/sous-categories-ventes` | Sous-catégories dans la tendance des ventes |
| `claude/eloquent-brahmagupta-913xee` | Autre session, fusionnée par la demande n° 18 |

Septembre 2026 :

| Branche | Sujet |
|---|---|
| `feat/inventaire-etape1` | Import d'inventaire |
| `feat/commandes-mael-etape1` à `etape4` | Bon de commande simplifié (quatre branches) |
| `fix/commande-fiche-produit`, `fix/commande-latence`, `fix/ecran-commande`, `fix/envoi-equipier` | Corrections de l'écran de commande |
| `fix/securite-acces` | Accès de l'équipe |
| `fix/compteurs-produits`, `fix/produits-desactivees` | Produits désactivés hors des listes et compteurs |
| `feat/import-prix` | Import des prix |
| `chore/eslint-warnings` | Nettoyage des avertissements |

Avant l'été 2026 :

| Branche | Sujet |
|---|---|
| `feat/fiche-salle-pdf` | Fiche salle pour les serveurs (contenu repris dans `main`) |
| `claude/supplier-orders-api-CZgkG` | Premières commandes fournisseurs |
| `claude/financial-dashboard-SJmHQ`, `claude/bold-wu` | Premiers tableaux de bord |
| `feature/recettes-v2` | Recettes version 2 |
| `feat/ux-stabilisation-A` | Stabilisation de l'interface |

## Ce que je n'ai pas vérifié

- Les branches qui n'existeraient que sur l'ordinateur de Paul ou de Pierre : je ne vois que GitHub.
- Les demandes de fusion déjà fermées. Une seule est ouverte : la n° 3.
- Si le script Drive de `claude/blissful-dirac-4oenie` est celui qui tourne réellement.

## Ménage proposé (à ne faire qu'avec ton accord)

Les 42 branches fusionnées peuvent être supprimées sans rien perdre : leur contenu est dans `main`.
Les trois abandonnées aussi, après un dernier regard. Les cinq « pas fusionnées » demandent une décision chacune.
