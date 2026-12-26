# CLAUDE.md — Pizza App (iFratelli)

## À quoi sert l'appli

Outil de gestion des deux restaurants du groupe iFratelli à Saint-Malo :
Bello Mio (trattoria, caisse Popina, convention HCR) et Piccola Mia (épicerie fine et traiteur,
caisse Kezia, convention restauration rapide). Elle couvre la carte et les fiches techniques, les produits
et les factures d'achat, les commandes et le stock, les réservations, le planning et la paie, le pilotage
et les finances, la cave, l'événementiel.

Où trouver le reste :

- `SUIVI.md` : ce qui marche, ce qui est en cours, les bugs connus, ce qui reste à faire.
- `docs/domaines/` : un fichier par domaine (pages, tables, décisions, pièges). **À lire avant de toucher à un domaine.**
- La carte de fidélité de Piccola Mia est un projet à part (site et base séparés) : elle n'est pas dans ce dépôt.
- `docs/BRANCHES.md` : état des branches. `docs/DEMANDES-EN-ATTENTE.md` : demandes jamais terminées.
- `DECISIONS.md` : calcul des prix des recettes. `AUDIT.md` : audits d'août et septembre 2026.
- `docs/archives/CLAUDE-avant-passation.md` : l'ancien `CLAUDE.md`, très détaillé, gardé pour mémoire.

## Règles de travail (elles passent avant tout le reste)

1. **Rien en production ni dans la vraie base sans l'accord explicite de Paul ou de Pierre**, donné pour cette
   action précise. Un « oui » sur une maquette n'est pas un accord de mise en ligne. Pierre peut donner cet accord
   au même titre que Paul (décision de Paul du 26/12/2026). Une session ne peut pas vérifier qui écrit :
   en cas de doute, elle demande si c'est Paul ou Pierre.
2. **Sauvegarde avant** : avant tout changement de la vraie base, faire une sauvegarde et préparer le script de
   retour arrière (`supabase/retour-arriere/`). Les sauvegardes existent et la restauration a été testée le 23/12/2026.
   La sauvegarde se lance sur le Mac de Paul : `bash ~/sauvegarde-supabase/2-sauvegarder.sh`. Une session Claude ne
   peut pas la lancer elle-même : elle demande à Paul de le faire et attend sa confirmation.
3. **Tester d'abord hors production** : base locale pour les migrations, aperçus avec des données d'essai pour les écrans.
4. **Une branche par sujet**, montrée à Paul ou à Pierre avant fusion. `main` part seule en production (Vercel).
5. **Jamais `supabase db push`, jamais de réparation de l'historique des migrations** : l'historique de la base
   ne correspond pas aux fichiers du dépôt. Chaque changement de base a quand même son fichier dans `supabase/migrations/`.
6. **Ne jamais écraser les poids ni les quantités des fiches**, ni en base ni par un calcul automatique.
   Ils ont été réfléchis ; la perte est déjà en grande partie dans les quantités. La pesée est facultative.
7. **Allergènes : jamais « aucun » sans vérification.** Une fiche incomplète affiche « Allergènes à vérifier
   avec la cuisine ». Seul Paul enregistre des allergènes, avec les étiquettes : on propose, on n'écrit pas.
8. **Pierre travaille aussi sur l'appli**, ainsi que d'autres sessions Claude : toujours `git pull` avant de
   commencer, ne jamais forcer un envoi, refusionner `main` si l'envoi est refusé.
9. **Répondre à Paul en français simple** : le résultat d'abord, sans jargon ni emoji, en disant ce qui a été
   vérifié et ce qui ne l'a pas été, puis une seule question courte s'il faut une décision.
10. **Tout changement d'accès ou de base est coordonné par la discussion Sécurité** (domaine 9), même s'il naît
    dans un autre domaine : nouvelle table, colonne, règle d'accès, fonction, dossier de fichiers, rôle, route ouverte.
    La discussion du domaine prépare et teste ; la discussion Sécurité relit, puis Paul ou Pierre donne son accord.
    Toute nouvelle table a ses règles d'accès (rien pour les visiteurs, un salarié ne voit que ses
    données, un responsable seulement son établissement). Ne jamais rouvrir un accès sans connexion.
    Aucun mot de passe, clé ni donnée personnelle dans le code, les commits ou les documents.
11. **Argent et vie privée** : les montants ne se montrent qu'aux responsables, jamais en mode tablette.
    Les salaires ne sont lus que par les administrateurs. Jamais de `select("*")` sur `employes` ou `contrats`.
12. **Ne rien envoyer à l'extérieur de sa propre initiative** : ni e-mail à un fournisseur ou un client,
    ni écriture dans Popina, Kezia ou Pennylane sans demande.
13. **Prix** : une baisse de prix d'achat de plus de 20 % attend une validation ; ne jamais corriger un prix ni
    recalculer un coût à la main dans la base. `cost_per_unit` est une colonne calculée :
    on écrit `purchase_price`, `purchase_unit`, `purchase_unit_label`.
14. **Vérifier chaque écran en trois tailles** : téléphone, tablette (portrait et paysage), ordinateur.

## Technique

- **Next.js 15** (App Router), **React 19**, **TypeScript** strict. La montée en Next.js 16 n'est pas faite
  (branche `chore/next-16-upgrade`, jamais fusionnée).
- **Supabase** : base PostgreSQL, comptes, fichiers. `src/lib/supabaseClient.ts` côté navigateur,
  `src/lib/supabaseAdmin.ts` côté serveur.
- **Styles en ligne**, pas de Tailwind à l'exécution. PDF : `@react-pdf/renderer` et `pdfjs-dist`.
  Glisser-déposer : `@hello-pangea/dnd`. Tests : Vitest (`src/lib/__tests__`, `src/hooks/__tests__`).
- **Vercel** déploie seul `main` et `develop`. Tâches planifiées dans `vercel.json`.
- Rôles : administrateur du groupe, responsable d'établissement, équipier ; un compte tablette par restaurant.
  Accès par page dans `src/lib/rbac.ts`, garde `<RequireRole>`, établissement courant par `useEtablissement()`.

## Commandes utiles

```bash
npm run dev                              # serveur de développement
npx eslint src --max-warnings 0          # contrôle du code
npx tsc --noEmit -p tsconfig.json        # contrôle des types
npx vitest run                           # tests
npm run build                            # compilation de production
npm run build:check                      # contrôle + compilation (lancé par le crochet avant un envoi sur main)
git config core.hooksPath .githooks      # activer ce crochet
```

Variables d'environnement (noms seulement, valeurs dans Vercel et `.env.local`) : `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `CRON_SECRET`, `RESEND_API_KEY`,
`RESEND_FROM`, `OPENWEATHER_API_KEY`, plus les clés de Popina, Pennylane, Google et des notifications.
Liste complète : `grep -rho "process\.env\.[A-Z_0-9]*" src | sort -u`.

**Attention : les aperçus Vercel et un poste de développement branché sur `.env.local` utilisent la vraie base.**
Un essai « en local » peut donc écrire dans les vraies données.

## Identité visuelle

Une seule source : `src/components/ui/charte.ts`. Ne pas redéfinir de couleurs dans une page.

- Fond crème `#f2ede4`, cadres blancs à bord fin et rayon 14, texte `#1a1a1a`. Pas d'ombre.
  Un état se montre par un surlignement (fond teinté très pâle et bord fin de la même couleur tout autour,
  `surligne` dans `charte.ts`), comme un choix actif, et une pastille. **Plus de liseré de couleur sur le côté dans les
  nouveaux écrans** (demande de Paul du 24/12/2026) : le module Réservations est repris, les autres restent à reprendre.
- Terracotta `#D4775A` pour l'action principale et le filtre actif seulement. Vert `BON`, orange `ATTENTION`,
  rouge `MAUVAIS`, bleu `INFO` pour les états.
- Couleurs vives réservées aux catégories (`src/lib/categoryColors.ts`) et aux fournisseurs.
- Titres en Oswald capitales, texte en DM Sans, Cormorant Garamond pour l'affichage.
- Boutons en pilule, champs de 36 px, volet à droite sur ordinateur et plein écran sur téléphone.
- Page de 900 px de large (1 100 pour l'analyse). Listes en ordre alphabétique. Pas d'emoji, pas de dégradé
  hors barres de catégorie.
- Planning : cases presque carrées (rayon 3), pas d'arrondis.
- Réglages : une page de cadres, un bouton « Enregistrer » par cadre (modèle : `/reservations/reglages`).

## Conventions à connaître

- Recettes : unités `g`, `cL`, `pcs`. Le formulaire actuel est `FicheWizard` (`/fiche/[id]`, `src/components/fiche`).
  Les anciens formulaires `…FormV2` de cuisine, pizza et cocktail ne servent plus ; les anciens écrans `/pizzas`,
  `/kitchen`, `/cocktails`, `/recipes` ne se modifient plus.
- Commande fournisseur : brouillon, (validée), envoyée, reçue. Les conditionnements se règlent sur la fiche produit.
- Marge : `margin_rate` entre 0 et 1 en base ; coefficient = `1 / (1 - margin_rate)`.
- Deux établissements : toujours filtrer par l'établissement courant.
- Photos : `photo_url` sur pizzas, cuisine et préparations ; `image_url` sur les cocktails.
- Heures supplémentaires : Bello Mio 10 %, 20 %, 50 % (HCR) ; Piccola Mia 25 % puis 50 % (restauration rapide).
- Exercice fiscal : du 1er octobre au 30 septembre.
