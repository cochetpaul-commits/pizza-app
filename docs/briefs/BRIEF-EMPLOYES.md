# Brief — Discussion Employés (domaine 11)

Écrit le 26/12/2026 par la discussion Planning, à la demande de Paul. À coller au début de la nouvelle discussion.

## Ce que Paul demande

« Revoir proprement toutes les fiches employés pour que tous les paramètres soient bien affectés à tous les modules. »

La fiche d'une personne nourrit le planning, la pointeuse, les congés, la paie, les pourboires, les accès et la
tablette. Aujourd'hui une information qui manque sur une fiche ne se voit que quand un module se trompe.
Le but : une fiche claire, complète, et dont chaque champ sert vraiment quelque part.

## Avant de commencer

1. Lire `CLAUDE.md` (les règles de travail passent avant tout), `SUIVI.md`, puis
   `docs/domaines/11-employes.md`, `docs/domaines/5-planning-rh-paie.md` et `docs/domaines/9-socle-acces-securite.md`.
2. `git pull`. Une branche par sujet. Rien dans `main` ni dans la vraie base sans l'accord de Paul ou de Pierre.
3. Jamais de `select("*")` sur `employes` ou `contrats`. Les salaires ne sont lus que par les administrateurs.
   Aucun nom, salaire ni donnée personnelle dans les commits ou les documents : des comptes, pas des listes.

## Première étape : un état des lieux, sans rien modifier

Pour chaque champ de la fiche : où il est saisi, quels modules le lisent, ce qui se passe quand il est vide.
Puis, en lecture seule dans la base, combien de fiches actives sont incomplètes. Rendre le tout à Paul en français
simple, avec la liste de ce qu'il doit compléter lui-même (un contrat, une date) et de ce que l'appli doit corriger.

Compte relevé le 26/12/2026 (fiches actives, lecture seule) :

| | Bello Mio | Piccola Mia |
|---|---|---|
| Fiches actives | 11 | 5 |
| Sans contrat actif | 1 | 2 |
| Sans métier | 2 | 1 |
| Sans équipe enregistrée | 1 | 2 |
| Sans compte de connexion | 1 | 1 |
| Rattachées à plusieurs établissements | 1 | 0 |
| Masquées du planning | 1 | 1 |

## Ce qu'on sait déjà

- **L'équipe d'une personne a deux sources** : le métier (`employes.poste_id`, lié à une équipe et à un établissement)
  et la liste `employes.equipes_access`. Le planning prend l'équipe du métier, sinon la première de la liste.
  La fiche écrit la liste ; rien ne garantit que les deux disent la même chose.
- **Une seule équipe pour tous les établissements.** Une personne rattachée aux deux restaurants ne peut pas être
  « Salle » ici et « Shop » là. La discussion Planning traite ce point (équipe par établissement, et affichage
  hachuré de la présence dans l'autre restaurant) : ne pas le refaire, mais s'aligner dessus.
- **La fiche (`src/app/rh/employe/[id]/page.tsx`) fait 2 245 lignes**, avec des champs lus par
  `document.getElementById` et des couleurs écrites en dur : elle ne suit ni la charte (`src/components/ui/charte.ts`)
  ni le modèle des réglages (une page de cadres, un bouton « Enregistrer » par cadre).
- **Corrigé le 26/12/2026** : la liste des équipes ne se chargeait que si la personne avait un contrat actif.
- **Établissement principal et établissements de rattachement** : `etablissement_id` et `etablissements_ids`
  coexistent ; à vérifier qu'ils restent cohérents quand on change l'un.
- `/api/rh/rup` lit `employes` avec `select("*")` côté serveur : à relire (qui peut télécharger le registre).

## Ce que Paul attend à l'écran

- Une fiche en cadres séparés, un bouton « Enregistrer » par cadre, pas de liseré de couleur sur le côté.
- Pour chaque fiche, un signal clair de ce qui manque et de ce que ce manque bloque (« sans contrat : pas d'heures
  de contrat dans le planning ni dans la paie »).
- Vérifier chaque écran en téléphone, tablette (portrait et paysage) et ordinateur.

## Ce qui ne se décide pas dans cette discussion

- Toute nouvelle colonne, table ou règle d'accès passe par la discussion Sécurité, avec sauvegarde et accord.
- Les allergènes, les prix et les quantités des fiches techniques n'ont rien à voir avec ce domaine.
- Le planning, la paie et les congés restent dans la discussion Planning : si une correction de fiche change leur
  calcul, le lui signaler plutôt que de modifier leurs règles.
