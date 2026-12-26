# Employés

Domaine créé le 26/12/2026 à la demande de Paul, détaché du domaine 5 (Planning, équipe, paie) pour travailler
la fiche d'une personne à part. Le brief de départ est dans `docs/briefs/BRIEF-EMPLOYES.md`.

## En une phrase

La fiche de chaque salarié et la liste de l'équipe : identité, contrat, métier, équipe, établissements, accès,
et la garantie que chaque module (planning, pointeuse, congés, paie, pourboires, tablette) y trouve ce qu'il lui faut.

## Pages

| Adresse | À quoi elle sert | Qui y a accès |
|---|---|---|
| `/rh/equipe` | Liste de l'équipe, échéances à 30 jours, invitation | Droit « voir l'équipe » (`profil.view_team`) |
| `/rh/employe/[id]` | Fiche d'une personne : identité, contrat, absences, accès, indisponibilités, équipes gérées, registre | Administrateurs et responsables ; champs confidentiels et salaire : administrateurs |
| `/personnel`, `/settings/employes` | Redirections vers `/rh/equipe` | |

Depuis le 26/12/2026, le nom d'une personne dans le planning (grille de la semaine, vue Mois) mène à sa fiche.

## Tables

| Table | Rôle | Règle |
|---|---|---|
| `employes` | La fiche ; `poste_id` (métier), `equipes_access` (équipes), `etablissement_id` et `etablissements_ids`, `affichage_planning` | Lecture limitée à `EMPLOYE_COLONNES` ; jamais de `select("*")` |
| `contrats`, `contrat_elements` | Contrats et primes | Le salaire ne sort que par `contrats_admin()` |
| `postes` | Métiers (`type = 'metier'`) et étiquettes de service (`type = 'etiquette'`), par établissement et par équipe | |
| `equipes` | Équipes de chaque établissement | |

## Fichiers clés

- `src/app/rh/employe/[id]/page.tsx` (fiche), `src/app/rh/equipe/page.tsx` (liste),
  `src/components/rh/AddCollaborateurModal.tsx` (création), `src/components/planning/EquipesGereesFiche.tsx`.

## Pièges

- L'équipe d'une personne a deux sources (métier et `equipes_access`) ; le planning prend celle du métier d'abord.
- Une seule équipe pour tous les établissements : traité par la discussion Planning (équipe par établissement).
- Les règles du domaine 5 (confidentialité des salaires, code tablette) et du domaine 9 (accès) s'appliquent ici.

## État des lieux du 26/12/2026 (lecture seule, rien modifié)

### Ce que la fiche permet vraiment de saisir

La page affiche cinq cadres : Identité, Travail, Indisponibilités, Compte et accès, Dossier, puis l'historique des
absences. Le reste du fichier (fenêtres Contrat, Avenant, Prime, Transport, Disponibilités, Planification, soit
environ 700 lignes) n'est ouvert par aucun bouton : c'est du code mort.

| Information | Saisie où | Lue par | Si elle manque |
|---|---|---|---|
| Prénom, nom, e-mail, téléphone | Fiche (Identité) ; e-mail et téléphone aussi dans « Mon compte » | Partout ; l'e-mail sert à inviter et à relier le compte | Sans e-mail : pas d'invitation possible |
| Établissements (`etablissements_ids`, le premier devient `etablissement_id`) | Fiche (Travail), enregistré au clic ; un déclencheur de la base garde les deux d'accord | Planning, paie, congés, équipe : par la liste. Tablette et rattachement du compte : par le principal seulement | Une personne de deux établissements ne peut s'identifier sur la tablette que dans le principal |
| Équipe (`equipes_access`, la première) | Fiche (Travail), lue par `getElementById` au moment de « Sauvegarder » ; création | Congés (règles d'absences simultanées, soldes), masse salariale, tablette ; planning seulement si pas de métier | Personne rangée « sans équipe » ; les plafonds d'absents par équipe ne la voient pas |
| Métier (`poste_id`) | Fiche (Travail) ; la liste est filtrée par l'équipe choisie | Planning (équipe et couleur), pourboires (équipe, par le métier seul), suivi, paie | Planning : équipe de la liste à la place ; pourboires : pas d'équipe |
| Contrat : type, salaire | Fiche (Travail), seulement s'il existe déjà un contrat actif | Planning, paie, masse salariale, échéances, registre | Voir « sans contrat » ci-dessous |
| Contrat : heures et jours par semaine, forfait jour, début, fin, fin d'essai, emploi, qualification | **Nulle part** (fenêtre Contrat inaccessible) ; valeurs venues de l'import Combo | Planning (compteur d'heures), paie, repos compensateur, échéances, registre, objectifs | Impossible à corriger ou à créer depuis l'appli |
| Dates d'entrée et de sortie | Fiche (Travail), enregistré à chaque frappe | Paie (période réelle), soldes de congés, suivi (entrées et sorties), pourboires | Sans entrée : solde de congés non calculable ; paie sur toute la période |
| Matricule | Fiche (Dossier, administrateurs) ; création | Fichier SILAE, export comptable, pourboires | Vide ou non numérique : la personne n'est pas dans le fichier SILAE (l'écran Paie le signale) |
| Compte (`auth_user_id`), rôle, exceptions de droits, équipes gérées | Fiche (Compte et accès), administrateurs | Connexion, Mon planning, Mes congés, notifications | Sans compte : ne voit ni planning ni congés, ne reçoit aucun avis |
| Code tablette | Fiche (Compte et accès), par le serveur | Badgeuse et actions signées sur la tablette | Ne peut pas pointer ni signer sur la tablette |
| Formé à la pâte (`pate_autorise`) | Fiche (Compte et accès) | Module pâte | Ne peut pas lancer de fournée |
| Opérateur de caisse (`popina_operateur`) | Fiche (Identité) | Mon tableau (ventes de la personne) | Pas de chiffre personnel |
| Indisponibilités | Fiche et « Mon compte » | Planning (signal) | Rien |
| Adresse, naissance, n° de sécurité sociale | Fiche (Dossier, administrateurs) | Registre du personnel | Ligne incomplète dans le registre |
| Masquée du planning (`affichage_planning`) | **Nulle part** dans l'appli | Planning, paie, soldes de congés, suivi, conseil d'effectif | Une fiche masquée sort aussi de la paie et des congés, sans qu'un écran le dise |
| Participe aux pourboires (`participe_pourboires`) | **Nulle part** ; absente de `EMPLOYE_COLONNES` | Pourboires | |
| Fiche active (`actif`) | **Nulle part** sur la fiche (seule la suppression définitive existe) | Tous les modules | Une personne partie reste active, ou doit être supprimée avec tout son historique |
| Masquée du registre (`affichage_rup`), reprise de congés (`cp_n_minus_1`) | Registre : nulle part ; reprise : écran Congés | Registre, soldes | |
| Genre, nationalité, ancienneté, visite médicale, contact d'urgence, téléphone fixe, note, handicap, titre de séjour, situation familiale | **Nulle part** (chargés puis réécrits tels quels) | Registre (genre, nationalité, ancienneté) ; échéances (prochaine visite médicale) | L'échéance « visite médicale » de la page Équipe ne peut jamais s'afficher |
| `nom_usage`, `civilite`, `tel_fixe`, IBAN, `motif_sortie`, `combo_id`, `combo_contract_id` | Nulle part | Aucun écran (les identifiants Combo servent à la recopie Combo) | |

### Sans contrat actif

Le planning compte la personne comme un CDI à 35 h. La paie fait de même et sort ses heures avec ce contrat supposé.
La masse salariale et les objectifs l'ignorent. Les échéances (fin d'essai, fin de CDD) ne la voient pas.
Et l'appli ne permet pas de créer le contrat : une personne ajoutée par « Ajouter un employé » reste sans contrat.

### Défauts relevés dans le code

- « Sauvegarder » (un seul bouton, en haut) réécrit toute la fiche, y compris les champs qu'on ne peut pas voir.
- Sans contrat actif, « Type de contrat » et « Salaire » se saisissent mais ne s'enregistrent pas, sans message.
- Établissements et dates s'enregistrent au clic, sans contrôle d'erreur ; le reste attend « Sauvegarder ».
- Un responsable qui change l'équipe voit tout son enregistrement refusé par la base (équipe réservée aux administrateurs).
- Le bouton « Registre du personnel » s'affiche pour les responsables, mais la route le réserve aux administrateurs
  (c'est la route qui a raison). Elle lit `employes` avec `select("*")` côté serveur : à réduire aux colonnes utiles.
- L'équipe n'a pas la même source selon le module : métier d'abord (planning), métier seul (pourboires),
  liste seule (congés, soldes, tablette).
- Le lien « Retour » pointe vers `/settings/employes` (une redirection). Couleurs en dur, dégradé dans l'en-tête,
  libellés sans accents : hors charte.

### Comptes dans la vraie base (fiches actives, aucun nom)

| | Bello Mio | Piccola Mia |
|---|---|---|
| Fiches actives | 11 | 5 |
| Sans contrat actif | 1 | 2 |
| dont avec des services depuis 60 jours | 0 | 1 |
| Sans matricule numérique (hors fichier SILAE) | 6 | 4 |
| dont avec des services depuis 60 jours | 5 | 3 |
| Sans métier | 2 | 1 |
| Sans équipe dans la liste | 1 | 2 |
| Sans aucune équipe (ni métier ni liste) | 1 | 1 |
| Sans compte de connexion (toutes ont un e-mail) | 1 | 1 |
| Sans code tablette | 3 | 3 |
| Sans date d'entrée | 1 | 1 |
| Sans téléphone | 2 | 1 |
| Sans n° de sécurité sociale | 2 | 1 |
| Sans date de naissance | 9 | 5 |
| Sans prochaine visite médicale | 11 | 5 |
| Sans contact d'urgence | 10 | 5 |
| Sans opérateur de caisse | 8 | 5 |
| Masquées du planning | 1 | 1 |
| Hors pourboires | 2 | 0 |
| Rattachées à plusieurs établissements | 1 | 0 |
| Fiches inactives | 4 | 0 |
| dont encore un contrat actif | 1 | 0 |
| dont sans date de sortie | 2 | 0 |

Cohérent dans la base : établissement principal toujours premier de la liste, aucun métier d'un autre établissement,
aucune équipe du métier différente de la première équipe de la liste, jamais deux contrats actifs, tous les contrats
actifs ont des heures et un emploi.

## Fait le 26/12/2026 sur la branche `claude/eager-tesla-h89xmx` (pas dans `main`)

- **Cadre Contrat** (`src/components/rh/CadreContrat.tsx`) : le contrat actif se crée et se corrige sur la fiche, avec son
  bouton « Enregistrer » (type, heures et jours, forfait jour, début, fin, fin d'essai, emploi, qualification, salaire).
  Écriture réservée aux administrateurs, comme dans la base ; un responsable lit, sans salaire. Aucun changement de base.
- **Signal « ce qui manque »** (`src/components/rh/CeQuiManque.tsx`, règles dans `src/lib/rh/completude.ts`, tests
  `rhCompletude.test.ts`) : en tête de fiche, chaque manque et ce qu'il bloque. Une fiche masquée du planning ne se voit
  réclamer ni matricule, ni équipe, ni code tablette.
- « Sauvegarder » n'écrit plus le type de contrat ni le salaire.
- Pas encore fait : le même signal dans la liste `/rh/equipe` ; la reprise des autres cadres ; le retrait du code mort.

## À vérifier

- Non vérifié : le comportement réel des déclencheurs dans la vraie base (lu dans les migrations seulement), et aucun écran n'a été ouvert.
- La liste `/rh/equipe` n'a pas été relue en détail.
