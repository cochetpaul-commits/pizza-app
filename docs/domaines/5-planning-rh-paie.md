# Planning, équipe et paie

## En une phrase

Tout ce qui concerne les salariés : leur fiche, le planning de la semaine, le pointage, les congés, les pourboires et la préparation de la paie pour le cabinet comptable ; ce module remplace Combo, dont l'abonnement s'arrête en mars 2027.

## Pages

| Adresse | À quoi elle sert | Qui y a accès (vérifié dans la page ou `src/lib/rbac.ts`) |
|---|---|---|
| `/rh/planning` | Grille de la semaine : services, absences, alertes légales, publication, vue Jour en frise, budget et conseil d'effectif, recopie et comparaison Combo | Administrateurs et responsables |
| `/rh/planning/mois` | Redirige vers `/rh/planning?vue=mois` : le Mois est une des quatre vues du planning (bouton Jour, Semaine, Mois, Étiquettes, en ligne depuis le 25/12/2026). Dans les vues Étiquettes et Mois, le glisser passe par `src/hooks/useGlisserCase.ts` (souris, et doigt après un appui maintenu) | Administrateurs et responsables |
| `/rh/planning/configuration` | Ouverture, équipes, étiquettes, services favoris, alertes, pointeuse, position du restaurant | Administrateurs seulement |
| `/rh/controle` | Contrôle du jour : prévu, pointé, heures réelles proposées, validation groupée | Administrateurs et responsables |
| `/rh/paie` | Variables de paie d'une période, fichier SILAE, export comptable Excel, export nuit et dimanches, repos compensateur, onglet pourboires | Administrateurs et responsables |
| `/rh/suivi` | Tableau de bord de la semaine : heures, ventes, productivité, absences, entrées et sorties | Administrateurs et responsables (le coût réel par contrat : administrateurs) |
| `/rh/journal` | Journal d'activité : qui a validé, corrigé, supprimé, publié | Administrateurs et responsables |
| `/rh/conges` | Demandes à trancher, soldes, vue de l'année, règles d'absences simultanées, fermetures et périodes bloquées | Les trois rôles dans la page, mais `rbac.ts` la réserve aux responsables (voir « À vérifier ») |
| `/rh/equipe` | Liste de l'équipe, échéances à 30 jours (fin d'essai, fin de CDD, visite médicale), invitation | Droit « voir l'équipe » (`profil.view_team`) |
| `/rh/employe/[id]` | Fiche d'une personne : identité, contrat, absences, accès, indisponibilités, équipes gérées, registre du personnel | Administrateurs et responsables ; champs confidentiels et salaire : administrateurs |
| `/rh/pourboires` | Répartition des pourboires du mois | Droit « heures de l'équipe » (`heures.edit_team`) |
| `/rh/emargement` | Feuille d'émargement de la semaine (ancien écran, lit `shifts` directement) | Administrateurs |
| `/mon-planning` | Le salarié voit ses services publiés, ses collègues du jour, la note du jour, propose un échange, pointe depuis son téléphone | Tout le monde |
| `/mes-conges` | Le salarié pose et suit ses demandes, voit son solde | Tout le monde |
| `/rh/masse-salariale` | Simple redirection vers `/analyse/masse-salariale` (domaine Pilotage) | |
| `/personnel`, `/settings/employes` | Simples redirections vers `/rh/equipe` | |

`CLAUDE.md` cite encore `/plannings` et `/rh/rapports` : ces deux pages n'existent plus.

## Routes serveur

| Route | Rôle |
|---|---|
| `/api/planning/publier` | Publie les brouillons d'une semaine (tous ou une liste), écrit le journal, prévient chaque salarié |
| `/api/planning/avis` | Prévient un salarié quand un service publié est supprimé, ou l'équipe du jour quand une note est posée |
| `/api/planning/moi` | La semaine du salarié connecté (jamais les brouillons) |
| `/api/planning/jour` | L'équipe du jour pour l'Accueil |
| `/api/planning/presences` | Heures par personne et par semaine pour la masse salariale (planning de l'appli, sinon archive Combo figée) |
| `/api/planning/suivi` | Chiffres du tableau de bord de la semaine et du bandeau budget |
| `/api/planning/conseil` | Conseil d'effectif : couverts attendus et personnes conseillées par équipe (lecture seule, aucun nom, aucun salaire) |
| `/api/planning/echanges` | Échange ou cession d'un service entre salariés, accord du collègue puis validation d'un responsable |
| `/api/planning/repos` | Compteur de repos compensateur d'une personne : solde, historique, solde de départ, correction |
| `/api/planning/recopier-combo` | Recopie à la main une semaine de Combo (services et absences) |
| `/api/planning/comparer-combo` | Recopie puis compare contrat, heures et absences personne par personne |
| `/api/pointage` | Badgeuse : arrivée et départ à l'heure du serveur, depuis la tablette (code PIN) ou le téléphone (position contrôlée) |
| `/api/conges` | Demandes du salarié connecté (lire, poser, annuler), contrôle des règles, avis aux responsables |
| `/api/conges/decision` | Un responsable valide ou refuse ; peut passer outre une règle (`force`) |
| `/api/conges/soldes` | Soldes de congés payés ; le responsable cale le solde sur un bulletin (« reprise ») |
| `/api/rh/export-paie` | GET : variables, fichier SILAE, `format=xlsx` (export comptable), `format=nuit`. POST : recopie Combo sur la période. PUT : codes SILAE des absences. PATCH : heures mises en repos compensateur |
| `/api/rh/rup` | Registre unique du personnel en PDF |
| `/api/pourboires`, `/api/pourboires/pdf` | Pot du mois, jours comptés, parts, ajustements ; PDF pour le cabinet |
| `/api/push/subscribe` | Enregistre ou retire l'abonnement aux notifications d'un téléphone |
| `/api/rh/compteurs`, `/api/rh/productivite` | Anciennes routes, plus appelées par aucun écran (voir « À vérifier ») |

Routes voisines utilisées par ce domaine : `/api/tablette/code` et `/api/tablette/identifier` (code PIN), `/api/analyse/heures` (lit encore l'historique Combo pour les périodes anciennes).

## Tables et fonctions de la base

| Nom | Rôle | Lue / écrite par |
|---|---|---|
| `shifts` | Services : prévu, réel, pauses, repas, statut (`brouillon`, `publié`, `validé`), `source` (`app` ou `combo`), signature de validation | Écrite directement par le navigateur dans `Planning.tsx` (sous les règles d'accès de la base), et par le serveur (publication, pointage, échanges, recopie Combo) |
| `absences` (+ `absences_archives`) | Congés et absences, heures comptées, statut ; l'archive est une copie de secours du 23/12/2026, jamais lue | Navigateur (responsables), `/api/conges*`, recopie Combo |
| `employes`, `contrats`, `contrat_elements` | Fiches, contrats (heures, forfait jour, fin d'essai), primes | Écrans Équipe et fiche ; lecture limitée à `EMPLOYE_COLONNES` |
| `postes`, `equipes` | Métiers et étiquettes de service (`type`), équipes et couleurs, collaborateurs habituels d'une étiquette | Configuration du planning |
| `pointages` | Journal des pointages (avec le mot d'explication d'un retard) | Écrit par le serveur seulement |
| `indisponibilites` | « Je ne peux pas travailler » : signalé au responsable, ne bloque rien | Salarié et responsable |
| `shifts_a_pourvoir` | Besoin posé sans personne ; devient un service en brouillon à l'attribution | Responsables |
| `echanges_shifts` | Demandes d'échange ; une seule demande en cours par service | Serveur seulement |
| `planning_notes` | Note du jour par établissement | Responsables ; servie aux salariés par le serveur |
| `journal_activite` | Trace des actions, remplie par des déclencheurs (`journal_shifts`, `journal_absences`, `journal_contrats`) et par la publication ; aucun salaire dedans | Lecture `/rh/journal` |
| `repos_compensateurs` | Journal par salarié : `initial`, `acquis` (une ligne par période de paie), `correction` | Écrit par le serveur seulement (`/api/planning/repos`, `/api/rh/export-paie`) |
| `conges_regles`, `conges_periodes` | Plafond d'absents en même temps par équipe ; fermetures et périodes bloquées | `/rh/conges`, `src/lib/conges/regles.ts` |
| `pourboires_ajustements` | Acompte, report, « ne pas compter » | `/api/pourboires` |
| `etablissement_params` | Réglages du planning : `planning_alertes`, `planning_pointage`, `planning_semaines_favorites`, `silae_codes`, horaires, services favoris | Les clés sensibles sont réservées aux administrateurs (`cle_planning_admin`) |
| `notifications`, `push_subscriptions` | Cloche de l'appli ; abonnements des téléphones | `src/lib/notifier.ts`, `/api/push/subscribe` |
| `combo_presences` | Archive des présences Combo, figée depuis le 20/12/2026 | Lue par `/api/planning/presences` |
| `compteurs_employe`, `signatures` | Tables de l'ancien module (mars 2026) ; ne servent plus qu'au nettoyage quand on supprime un employé | Voir « À vérifier » |
| Fonctions `contrats_admin()`, `employe_confidentiel()` | Seule porte d'entrée vers le salaire et les données confidentielles, pour les administrateurs | Fiche employé, masse salariale, simulation |
| Fonctions `dans_mes_equipes()`, `equipes_gerees_moi()` | La base refuse à un chef d'équipe limité d'écrire hors de ses équipes | Règles d'accès de `shifts`, `absences`, `shifts_a_pourvoir` |
| Déclencheurs `shifts_validation_signee`, `employes_garde_modification` | La base écrit elle-même « validé par » ; seuls les administrateurs changent rôle, équipe et équipes gérées | |
| Fonction `ventes_services_periode` | Ventes et couverts par service (domaine Ventes), lue par le suivi et le conseil | |

## Tâches automatiques

Aucune dans ce domaine. La synchronisation Combo du matin (`/api/cron/combo-sync`) a été supprimée le 20/12/2026 et retirée de `vercel.json`. Les seuls automatismes sont dans la base : déclencheurs du journal et de la signature de validation.

## Fichiers clés (bibliothèques de règles, composants principaux, tests)

- Règles pures, dans `src/lib/planning/` : `semaine.ts` (durées, compteurs), `alertes.ts` (alertes réglables par établissement, bloquantes ou non), `exportPaie.ts` (variables et fichier SILAE), `exportComptable.ts` (classeur Excel au format Combo), `reposCompensateur.ts`, `nuitDimanche.ts`, `soldesConges.ts`, `absences.ts`, `controle.ts`, `pointage.ts`, `presences.ts`, `conseilEffectif.ts`, `frise.ts`, `echanges.ts`, `equipesGerees.ts`, `publication.ts`, `publicationSemaines.ts`, `miroirCombo.ts`, `comparaisonCombo.ts`, `paiePourboires.ts`, `suivi.ts`, `journal.ts`.
- Calcul légal : `src/hooks/useConventionLegale.ts` (`heuresSupSemaine`, `heuresSupLissees`). Ses fonctions `calculerBilanMensuel`, `genererExportSilae` et `exportSilaeToCSV` datent de l'ancien module et ne sont plus appelées.
- Accès à Combo : `src/lib/combo/` (`api.ts`, `miroirPlanning.ts`, `syncRests.ts`, `comparaison.ts`). `syncEquipe.ts`, `creerFiches.ts`, `rapportEmargements.ts` ne sont plus appelés par aucune route.
- Pourboires : `src/lib/pourboires.ts` (règles), `src/lib/pourboiresMois.ts` (calcul du mois, côté serveur).
- Confidentialité : `src/lib/employeColonnes.ts`. Notifications : `src/lib/notifier.ts`, `src/lib/pushNotify.ts`, `src/lib/pushSubscription.ts`, `public/sw.js`.
- Congés : `src/lib/conges/regles.ts`, `src/lib/conges/annee.ts`. Échéances : `src/lib/rh/echeances.ts`.
- Composants : `src/components/planning/Planning.tsx` (grille, très gros fichier), `FriseJour.tsx`, `VoletsMobile.tsx`, `ExportPaie.tsx`, `ReposCompensateurs.tsx`, `ControleJour.tsx`, `MonPlanning.tsx`, `ConfigPlanning.tsx`, `SuiviSemaine.tsx`, `ConseilEffectif.tsx`, `BandeBudget.tsx` ; `src/components/pourboires/PourboiresMois.tsx` ; `src/components/conges/CongesAnnee.tsx` ; `src/components/rh/Echeances.tsx`.
- Tests, dans `src/lib/__tests__/` : vingt-six fichiers `planning*.test.ts`, plus `reposCompensateur`, `conseilEffectif`, `friseJour`, `paiePourboires`, `pourboires`, `congesAnnee`, `publicationSemaines`, `rhEcheances`, `notifier`, `codePin`, et les tests Combo (`comboRests`, `presencesCombo`, `syncEquipe`, `creerFiches`, `rapportEmargements`, `comparaison`).

## Décisions prises et pourquoi (liste datée quand la date est connue)

- 03/11/2026 : les heures prévues au contrat d'un 39 h (de 35 à 39 h) sont déjà dans le salaire de base chez SILAE ; les heures supplémentaires se comptent au-delà du contrat. Validé par le gérant et le cabinet. Avant, un 39 h exportait 4 h à 10 % chaque semaine, payées en double.
- 03/11/2026 : lissage des heures supplémentaires sur le mois (`heuresSupLissees`). Attention : dans le code, ce lissage ne sert qu'à l'écran Masse salariale. L'écran Paie et le fichier SILAE comptent semaine par semaine, sans compensation entre semaines, parce que c'est ce que fait l'export Combo (règle retrouvée le 18/12/2026 en recoupant un export réel).
- 17 au 19/12/2026 : planning écrit dans l'appli. Un service reste en brouillon tant qu'il n'est pas publié ; un brouillon n'est lisible que par les responsables.
- 18/12/2026 : la paie compte les heures, jours et repas sur les dates de la période ; les heures supplémentaires et manquantes sur les semaines entières qui se terminent dans la période. Seules les personnes avec un matricule numérique sont dans le fichier, comme chez Combo.
- 18/12/2026 : le pointage remplit les heures réelles mais ne valide rien ; le responsable relit et valide. Une arrivée en avance ne compte pas.
- 18/12/2026 : soldes de congés en jours ouvrables, calés sur un bulletin de paie (« reprise ») ; sans reprise, c'est une estimation.
- 26/12/2026 : équipe par établissement. Une fiche n'a qu'un métier, donc qu'une équipe ; pour une personne de plusieurs établissements (un administrateur), l'équipe se choisit dans chaque établissement, dans la configuration du planning (cadre « Équipe de chacun dans cet établissement »). Le choix est rangé dans `etablissement_params`, clé `planning_equipes_personnes` (pas de nouvelle table ni colonne) ; règle dans `src/lib/planning/equipesPersonnes.ts`. Il ne vaut que pour l'affichage du planning (grille, vue Mois) : congés, paie et équipes gérées lisent toujours la fiche. Les services faits dans l'autre établissement s'affichent hachurés, dans la couleur de l'équipe de là-bas, non modifiables ; ils ne comptent ni dans les heures ni dans les alertes d'ici.
- 19/12/2026 : réglages sensibles du planning (alertes, pointeuse, position, horaires) réservés aux administrateurs ; un administrateur peut publier malgré une alerte bloquante.
- 20/12/2026 : Combo n'est plus lu tout seul. Accueil, pourboires, chiffre par personne et masse salariale partent des services publiés ou validés de l'appli. Il reste une recopie à la main, à deux endroits : menu du planning (« recopier » et « comparer ») et bouton « Mettre à jour depuis Combo » de la Paie. Elle sert à comparer les exports avant mars 2027.
- 20/12/2026 : un chef d'équipe peut être limité à certaines équipes (`equipes_gerees` sur sa fiche) ; la base applique la même limite.
- 22/12/2026 : une absence prévient mais n'empêche plus de planifier. Un échange de services ne change les personnes qu'à la validation du responsable.
- 23/12/2026 : notifications (cloche, puis téléphone si activé) pour congés, publication, service supprimé, note du jour ; un envoi raté ne fait jamais échouer l'action.
- 23/12/2026 (le code porte la date du 24) : Piccola Mia en restauration rapide, IDCC 1501 : 25 % de la 36e à la 43e heure, 50 % au-delà, comme dans Combo. Avant, l'appli appliquait à tort 10/20/50. Bello Mio reste en HCR, IDCC 1979 : 10 % jusqu'à 39 h, 20 % jusqu'à 43 h, 50 % au-delà.
- 23/12/2026 : export comptable aux colonnes de Combo ; la synthèse a 69 colonnes pour Bello Mio et 70 pour Piccola Mia (vérifié par les tests).
- 23/12/2026 : repos compensateur tenu comme un journal ; une heure mise en repos donne l'heure plus sa majoration (1 h à 25 % = 1 h 15). On ne peut pas mettre en repos plus que les heures de la période, ni saisir deux périodes qui se recouvrent.
- 23/12/2026 : mêmes parts de pourboires dans l'écran Pourboires et dans la Paie (`pourboiresMois.ts`) ; la feuille « Pourboires » de l'export n'existe que pour un mois entier.
- 23/12/2026 : dans la frise, changer les horaires d'un service publié le repasse en brouillon ; un service validé ne bouge pas.
- 23/12/2026 : le conseil d'effectif décrit le rythme habituel de la maison (médiane des services passés), pas une norme du métier.
- Décisions du gérant, non visibles dans le code : le coffre-fort des bulletins reste chez SILAE ; pas de serveur dédié pour l'instant.

## Pièges à éviter

- `CLAUDE.md` dit encore « Piccola Mia … HS 10%/20%/50% » : c'est périmé depuis le 23/12/2026 (25 % puis 50 %).
- Ne jamais lire `employes` ou `contrats` avec `select("*")` à l'écran : passer par `EMPLOYE_COLONNES`. Le salaire ne sort que par `contrats_admin()`. Le code PIN (`code_pin`, `code_pin_hash`) n'est lu que par le serveur.
- Le planning écrit `shifts` depuis le navigateur : toute nouvelle règle doit aussi exister dans la base (règles d'accès), pas seulement à l'écran.
- La recopie Combo sur une semaine déjà saisie dans l'appli ajoute les services Combo à côté : les heures sont alors comptées deux fois (l'écran prévient). Elle ne touche jamais un service `source = 'app'`.
- Un brouillon n'est jamais une présence : pourboires, accueil et masse salariale ne lisent que `publié` et `validé`.
- Un service seulement publié compte en paie à ses heures prévues : valider les services avant d'exporter (l'écran le signale).
- Sans repas saisi sur les services, la paie compte un repas par service, comme Combo.
- Une absence sans code SILAE n'entre pas dans le fichier ; seul le congé payé a un code par défaut. Les heures complémentaires (temps partiel) n'y sont pas non plus.
- Forfait jour : ni compteur d'heures, ni heures supplémentaires.
- Les recopies Combo n'ont pas d'auteur : elles ne sont pas dans le journal d'activité.
- Semaine à cheval sur deux périodes de paie : elle part avec la période où tombe son dimanche.

## Liens avec les autres domaines

- Ventes et caisse : `ventes_services_periode`, `daily_sales`, `ventes_lignes` pour la productivité, le budget et le conseil d'effectif ; les clôtures de caisse donnent le pot des pourboires.
- Réservations : les couverts déjà réservés servent de plancher au conseil d'effectif.
- Pilotage : `/analyse/masse-salariale` et le chiffre par personne lisent `/api/planning/presences` et `/api/analyse/heures`.
- Accueil : équipe du jour (`/api/planning/jour`).
- Tablette : le code PIN identifie le salarié pour la badgeuse.
- Paramètres et accès : catalogue `src/lib/parametres.ts` (sections Équipe, Planning, Congés, Paie), rôles dans `src/lib/rbac.ts`.
- Événements : les congés s'affichent sur le calendrier des événements.

## À vérifier (ce dont tu n'es pas sûr)

- Ce qui n'existe pas dans le code : verrouillage d'une période de paie (seul le repos compensateur refuse deux périodes qui se recouvrent) ; génération des contrats de travail ; rôle comptable (trois rôles seulement : administrateur, responsable, équipier).
- Nuit et coupures : la synthèse de Piccola Mia a bien les colonnes « Heures majorées de nuit », « Repos compensateur de nuit » et « Coupure », mais elles restent vides. Les heures de nuit et les dimanches sortent dans un classeur à part, sans majoration. Les colonnes de salaire, de mutuelle, de RTT et de récupération sont vides aussi.
- Fichier SILAE : plusieurs lignes portent un libellé en clair à la place d'un code (heures travaillées, jours travaillés, heures manquantes), comme chez Combo. Point non tranché avec le cabinet, surtout pour Piccola Mia.
- Repos compensateur : la règle « l'heure plus sa majoration » est à confirmer avec Combo ou le cabinet. Le contingent annuel de 220 h figure comme constante mais n'est pas suivi.
- Lissage mensuel : le gérant le croit appliqué à la paie ; le code ne l'applique qu'à la masse salariale. À trancher avant le premier export réel sans Combo.
- Conseil d'effectif « Bello Mio seulement » : aucun filtre dans le code ; Piccola Mia reçoit simplement le message « aucun couvert de caisse par service ».
- Notifications sur téléphone : le nombre d'abonnements (un seul en décembre 2026) n'est pas vérifiable sans lire la base ; jamais testées sur un vrai téléphone. Les clés de notification devaient être recollées dans Vercel (`AUDIT.md`) : état inconnu.
- Je n'ai pas vérifié quelles migrations de décembre sont réellement appliquées en production (aucun accès à la base ici).
- `/rh/conges` : la page accepte les équipiers, `rbac.ts` la réserve aux responsables. Comportement réel à tester.
- `/api/rh/rup` lit `employes` avec `select("*")` côté serveur : à relire au regard de la règle de confidentialité (qui peut télécharger le registre).
- `/api/rh/compteurs`, `/api/rh/productivite`, les tables `compteurs_employe` et `signatures`, `/rh/emargement` et trois fichiers de `src/lib/combo/` semblent des restes de l'ancien module : à confirmer avant tout nettoyage.
- Branches du domaine : `claude/repos-compensateur`, `claude/planning-cases-combo`, `claude/planning-cartes-combo`, `claude/planning-frise-jour`, `claude/paie-onglets-pourboires`, `claude/conges-vue-annuelle` sont déjà contenues dans la branche courante. `origin/claude/hr-module-planning-JWYSf` (mars 2026) et `origin/wip/combo-ca-popina` (septembre 2026) ne le sont pas et paraissent abandonnées.

## Vérifié dans la vraie base le 23/12/2026 (lecture seule, à la passation)

- `repos_compensateurs` existe et est vide. `shifts_a_pourvoir`, `echanges_shifts`, `indisponibilites`, `journal_activite`, `absences_archives` existent.
- `compteurs_employe` et `signatures` (ancien module) existent encore.
- 3 abonnements aux notifications sur téléphone.
