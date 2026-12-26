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

## À vérifier

- Tout : cette fiche est un point de départ. L'état des lieux demandé par le brief doit la compléter.
