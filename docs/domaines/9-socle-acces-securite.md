# Socle : comptes, accès, sécurité, paramètres, tablette

## En une phrase

Tout ce qui tient l'application debout sans appartenir à un métier : la connexion, les rôles et les droits, la protection de la base et des routes serveur, la page Paramètres, le mode tablette partagée, les notifications, l'identité visuelle commune et le déploiement.

## Pages (tableau : adresse | à quoi elle sert | qui y a accès si tu l'as vérifié)

| Adresse | À quoi elle sert | Qui y a accès |
|---|---|---|
| `/login` | Connexion par e-mail et mot de passe, demande de nouveau mot de passe | Tout le monde (sans connexion) |
| `/login/ticket-imprime` | Page de retour après une impression de ticket ; ne montre aucune donnée | Tout le monde (sans connexion) |
| `/auth/callback` | Arrivée d'un lien reçu par e-mail (invitation, mot de passe oublié) | Tout le monde |
| `/auth/setup-password` | Choix du mot de passe à la première connexion | Personne invitée |
| `/installer` | Mode d'emploi pour installer l'appli sur téléphone, tablette ou ordinateur | Tout le monde (page publique, à partager) |
| `/session` | Changer d'établissement ou passer en vue groupe | Tout compte connecté |
| `/tablette` | Accueil du mode tablette : grosses touches Service, Cuisine, Achats et stock, météo, badgeuse | Tout compte connecté ; renvoie à l'accueil si le mode tablette n'est pas activé sur l'appareil |
| `/notifications` | Liste des notifications, activation des notifications sur l'appareil | Tout compte connecté |
| `/settings` | Paramètres : une tuile par module, rangées comme le menu | Tout compte connecté ; chacun ne voit que les réglages qu'il peut ouvrir |
| `/settings/section/[id]`, `/settings/module/[id]` | Sous-menus de Paramètres : réglages d'une section du menu, ou d'un module | Idem |
| `/settings/acces` | Accès de l'équipe : inviter, changer rôle et établissements, désactiver, réactiver, renvoyer l'invitation | Administrateurs (garde de page et de route) |
| `/settings/account` | Mon compte : nom, photo, mot de passe | Tout compte connecté |
| `/settings/categories` | Catégories (table `categories`) | Administrateurs |
| `/settings/etablissements`, `/new`, `/[id]` | Liste, création et fiche d'un établissement (équipes, postes, primes, périodes de modulation, intégrations) | Administrateurs |
| `/settings/finance` | Réglages financiers de l'établissement | Administrateurs |
| `/settings/stock` | Stock et doses (recalcul des sorties, doses automatiques) : relève du domaine Achats et stock | Administrateurs et managers |
| `/settings/employes` | Ancienne adresse : simple redirection | - |
| `/admin/popina-catalogue` | Ancienne page, remplacée par la Carte : simple redirection | - |

Il n'existe plus d'autre page sous `/admin`. La règle générale des pages est dans `src/lib/rbac.ts` : une page absente des listes est refusée à tous sauf aux administrateurs.

## Routes serveur (tableau : route | rôle)

| Route | Rôle |
|---|---|
| `src/middleware.ts` (filtre de toutes les routes `/api/*`) | Refuse (401) toute demande sans jeton de connexion valide, sauf la liste blanche ci-dessous. Garde en mémoire 60 secondes les jetons déjà validés |
| `/api/admin/acces` (GET, POST) | Liste des comptes, des établissements et des derniers changements ; invitation d'une personne. Administrateurs seulement (`adminAppelant`) |
| `/api/admin/acces/[id]` (PATCH, POST) | Changer rôle et établissements ; désactiver, réactiver, renvoyer l'invitation. Administrateurs seulement |
| `/api/admin/invite` (POST) | Ancienne adresse de l'invitation, mêmes règles que `/api/admin/acces` |
| `/api/auth/link-employe` (POST) | À la connexion, rattache le compte aux fiches employé actives qui portent la même adresse et complète ses établissements |
| `/api/tablette/identifier` (POST) | Reçoit le code à 4 chiffres, trouve l'employé actif de l'établissement, rend un jeton signé valable 16 heures. Ne change pas les droits de la tablette |
| `/api/tablette/code` (GET, POST) | Lire, fixer ou retirer le code tablette d'un employé (unique par établissement). Administrateurs et managers |
| `/api/push/subscribe` (POST, DELETE) | Enregistrer ou retirer l'abonnement aux notifications d'un appareil. N'exige pas d'établissement (correction du 23/12/2026) |
| `/api/version` (GET) | Numéro de la version en ligne, pour recharger une appli installée périmée ; dit aussi si chaque réglage serveur est présent, jamais sa valeur. Ouverte sans connexion |
| `/api/client-error` (POST) | Reçoit les plantages du navigateur (table `client_errors`). Ouverte sans connexion, taille bornée |
| `/api/claude` (POST), `/api/claude/insights` (GET) | Assistant et analyses rédigées par l'IA. Depuis le 25/12/2026 (branche, pas encore en ligne) : la première aux administrateurs, la seconde aux responsables de l'établissement qui voient les montants. Aucun écran ne les appelle |

Routes ouvertes sans connexion (liste complète, lue dans `src/middleware.ts`) : `/api/version`, `/api/client-error`, `/api/cron/*` (gardées par le secret des tâches), `GET /api/pennylane/sync` et `GET /api/meteo?action=fetch` (idem), `GET /api/widget/ca` (jeton propre au widget, vérifié dans la route), `/api/public/reservations` et `/api/public/reservations/suivi` (réservation en ligne et suivi par le client). Il y a donc plus d'une route ouverte, mais chacune porte sa propre garde ; les deux seules qui servent le public sont celles de la réservation. Écrit, pas encore en ligne : `/api/public/appels` (POST, les appels envoyés par Ubefone ; code secret de 256 bits dans l'adresse, empreinte seule en base, écriture seule ; domaine 4, « Qui appelle »).

## Tables et fonctions de la base (tableau : nom | rôle | lue/écrite par)

| Nom | Rôle | Lue / écrite par |
|---|---|---|
| `profiles` | Un compte : rôle, établissements autorisés, nom affiché, date de désactivation | `ProfileContext`, `EtablissementContext`, `getEtablissement.ts`, `accesEquipe.ts` |
| `employes` (colonnes `auth_user_id`, `custom_permissions`, `equipes_access`, `code_pin_hash`, `code_pin`) | Lien compte-fiche, exceptions de droits, code tablette | `ProfileContext`, routes tablette, `accesEquipe.ts` (le reste de la table : domaine Équipe) |
| `etablissements` | Les deux restaurants et leurs réglages | `EtablissementContext`, pages `/settings/etablissements` |
| `etablissement_params` | Réglages libres par établissement (clé, valeur) partagés entre appareils | `src/lib/etabParams.ts` et plusieurs domaines |
| `acces_journal` | Qui a changé quel accès, et quand. Lecture administrateurs, écriture serveur seulement | `accesEquipe.ts` |
| `journal_activite` | Qui a fait quoi sur planning, absences, contrats (rempli par des déclencheurs, sans aucun salaire) | Pages du domaine Équipe |
| `notifications`, `push_subscriptions` | Cloche de l'appli et abonnements des appareils | `notifier.ts`, `pushNotify.ts`, `/api/push/subscribe` |
| `client_errors` | Plantages remontés par les navigateurs | `/api/client-error` |
| `categories` | Catégories réglées dans `/settings/categories` | Page du même nom |
| `est_admin()`, `user_role()` | Le rôle de la personne connectée, lu dans `profiles` | Règles d'accès de la base |
| `etabs_manager()`, `etabs_acces()` | Établissements gérés, ou accessibles ; vides pour un compte désactivé | Règles d'accès |
| `mes_employes()`, `employes_geres()` | Fiches de la personne, fiches qu'elle gère | Règles d'accès |
| `user_has_etablissement_access()`, `cle_planning_admin()`, `est_manager_etab()`, `est_mon_employe()`, `etab_de_employe()` | Autres aides des règles d'accès | Règles d'accès |
| `employe_confidentiel()`, `contrats_admin()` | Seul chemin pour lire les colonnes confidentielles (administrateurs) | Domaine Équipe |
| `couper_sessions()` | Ferme les sessions d'un compte désactivé ; serveur seulement | `accesEquipe.ts` |
| `recherche_globale()` | Recherche de la barre du haut | `GlobalSearch.tsx` |
| Dossiers de fichiers | `recipe-images` (photos de recettes et photo de profil), `ingredients` (photos produits, lien public dans `IngredientAvatar.tsx`), `event-documents` et `catalogue-fiches` (privés depuis le 22/12/2026), `reception-documents`, `public` (logo à la création d'un établissement) | Voir « Pièges » |

## Tâches automatiques

Aucune tâche automatique n'appartient à ce domaine. Il fournit en revanche leur garde commune, `src/lib/cronAuth.ts` : sans le secret des tâches dans les réglages du serveur, toute tâche répond 503 (fermé par défaut) ; avec un mauvais secret, 401. La variante `cronOrAdminUnauthorized` laisse aussi un administrateur lancer la tâche à la main. Les onze tâches déclarées dans `vercel.json` sont décrites dans leurs domaines. Les routes `/api/cron/gemini-check` et `/api/cron/kezia-ingest` existent sans figurer dans `vercel.json` (elles sont appelées d'ailleurs ou à la main).

## Fichiers clés (bibliothèques de règles, composants principaux, tests)

- Droits : `src/lib/rbac.ts` (pages par rôle et par permission, refus par défaut), `src/lib/permissions.ts` (13 permissions, valeurs par défaut de chaque rôle), `src/components/RequireRole.tsx` (garde de page), `src/lib/ProfileContext.tsx` (`useProfile()`, `can()`), `src/lib/EtablissementContext.tsx` (`useEtablissement()`).
- Serveur : `src/middleware.ts`, `src/lib/getEtablissement.ts` (`getEtablissement`, `etabAccessDenied`, `roleDenied`, `adminAppelant`, `callerProfile`), `src/lib/cronAuth.ts`, `src/lib/supabaseAdmin.ts` (clé serveur, routes seulement), `src/lib/accesEquipe.ts`, `src/lib/montantsServeur.ts`.
- Navigateur : `src/lib/supabaseClient.ts` (verrou de session sans attente infinie), `src/lib/fetchApi.ts` (ajoute jeton, établissement et employé de la tablette à chaque appel), `src/lib/useVoirMontants.ts`.
- Tablette : `src/lib/tablette/` (`store.ts`, `codePin.ts`, `jeton.ts`, `acteur.ts`), `src/components/tablette/` (`TabletteVerrou.tsx`, `AccueilTablette.tsx`, `ReglageTablette.tsx`, `EmployeTabletteBouton.tsx`).
- Paramètres : `src/lib/parametres.ts` (catalogue de tous les réglages), `src/components/parametres/Parametres.tsx`, `src/hooks/useReglageDemande.ts`, `src/lib/sortieGardee.ts`, `src/lib/etabParams.ts`.
- Mise en page : `src/components/layout/` (`AppShell.tsx`, `Sidebar.tsx`, `SidebarNav.ts`, `MenuLateral.tsx`, `TopBar*.tsx`, `MobileHeader.tsx`, `GlobalSearch.tsx`, `BottomSheet.tsx`), `src/components/Providers.tsx`, `src/components/NotificationBell.tsx`, `src/components/EtablissementSelector.tsx`, `src/components/FreshnessGuard.tsx`.
- Identité visuelle : `src/components/ui/charte.ts`, `src/components/ui/` (`Tuile`, `EtatVide`, `TableauMobile`, `MenuFlottant`), `src/hooks/useBureau.ts` (`useBureau` à partir de 768 px, `useLarge` à partir de 1100 px).
- Base : `supabase/migrations/20260929100000` à `20260929100003` (sécurité des accès, partie 1), `20261219000000_journal_activite.sql`, `20261222000000_securite_acces_anonymes.sql`, `20261222150000_catalogue_fiches_prive.sql`, `20261223220000_rangement_droits.sql`, et les scripts de `supabase/retour-arriere/`.
- Configuration : `vercel.json`, `.githooks/pre-push`, `package.json`, `vitest.config.ts`, `.claude/launch.json` (serveur de test local sur le port 3005).
- Gardes par permission : `src/lib/permissionServeur.ts` (`permissionRefusee`, `appelantActif`, `etabOuvert`), le même droit que l'écran, exceptions de la fiche employé comprises.
- Tests (`src/lib/__tests__/`) : `gardesRoutes.test.ts` (toute route porte un contrôle, sauf les cinq ouvertes exprès), `accesEquipe.test.ts`, `jetonTablette.test.ts`, `parametres.test.ts`, `sortieGardee.test.ts`, `envoiGardeFou.test.ts`. Pas de test pour `rbac.ts`, `permissions.ts` ni `cronAuth.ts`.

## Décisions prises et pourquoi (liste datée quand la date est connue)

- 21/07/2026 : trois rôles, `group_admin` (les gérants), `manager` (responsable d'un établissement), `equipier`. Les anciens noms de rôle sont encore traduits par `normalizeRole`.
- 24/07/2026 : permission `performances.show_money` pour cacher les montants à qui n'a pas à les voir.
- 15/08/2026 : purge des permissions jamais lues ; il n'en reste que celles qu'un écran vérifie vraiment. Règle d'audit : toute nouvelle page se déclare dans `rbac.ts`.
- 20/08/2026 : une page refusée ne renvoie jamais vers `/` (boucle de redirections) mais vers une page sûre selon le rôle.
- 21/08/2026 : les pages peuvent être gardées par permission, pour ouvrir un droit à une personne par sa fiche sans changer son rôle. La règle la plus précise gagne.
- 03/09/2026 (vague 1) : filtre global des routes serveur, tâches fermées sans secret, tout appel du navigateur passe par `fetchApi`.
- 28-29/09/2026 (sécurité des accès, partie 1) : les droits sont vérifiés dans la base et pas seulement à l'écran. Un salarié ne voit que sa fiche, un responsable son établissement ; colonnes confidentielles masquées ; règles calculées une fois par requête (sinon la lecture des ventes dépassait le délai). Écran « Accès de l'équipe » : on ne retire jamais le dernier administrateur, on ne change pas son propre rôle, désactiver bloque sans supprimer, tout est journalisé.
- 30/10/2026 : mode tablette. La tablette reste connectée avec son propre compte ; chacun s'identifie par un code à 4 chiffres ; menus limités à Service, Cuisine, Achats et stock. Réglé par appareil.
- 24/12/2026 : un burger dans la barre du haut réduit le menu de gauche à une colonne d'icônes sur ordinateur et tablette, pour toute l'application (demande de Paul). Réglé par appareil (`src/lib/menuReplie.ts`) ; la largeur suit `--sidebar-width` et l'attribut `data-menu-replie` posé sur la page.
- 03/11/2026 : le code tablette reste lisible par les responsables (colonne `code_pin`, fermée en lecture aux navigateurs, lue par la route seulement).
- 05/11/2026 : le jeton de la tablette signe les actions au nom de la personne (commandes, réceptions, inventaires) ; coûts, prix et marges jamais sur la tablette, à l'écran (`useVoirMontants`) comme côté serveur (`montantsServeur.ts`).
- 23/11/2026 : retour au code après 5 minutes au moins ; pas de verrouillage pendant une fournée (06/11).
- 18/12/2026 : journal d'activité rempli par déclencheurs, sans salaire ; badgeuse sur la tablette.
- 22/12/2026 : après le contrôle du 21/12, vues, tables, fonctions et documents fermés aux visiteurs non connectés ; fiches PDF du catalogue privées. Chaque migration risquée a son script de retour arrière.
- 23/12/2026 : Paramètres refondus (catalogue unique, une tuile par module, `?reglage=<clé>`) ; écrans de réglages en page de cadres avec un bouton « Enregistrer » par cadre ; garde de sortie pour les changements non enregistrés.
- Règle pour toute nouvelle table : règles d'accès activées, rien pour les visiteurs, un salarié ne voit que ses données, un responsable seulement son établissement.
- Règle de base de données : l'historique des migrations de la base ne correspond pas aux fichiers du dépôt (changements appliqués en direct, constaté dans `AUDIT.md`). On ne lance jamais « supabase db push » ni de réparation de l'historique. Chaque changement a son fichier dans `supabase/migrations`.
- Déploiement : Vercel déploie seul les branches `main` et `develop` (`vercel.json`) ; le crochet `pre-push` lance la vérification et la compilation avant un envoi sur `main`.
- Identité visuelle : `charte.ts` est la seule source de couleurs et de styles ; chaque écran se vérifie en trois tailles (téléphone, tablette, ordinateur).

## Pièges à éviter

- Toute nouvelle route appelle une garde (`roleDenied`, `etabAccessDenied`, `adminAppelant`, `permissionRefusee`, `montantsAutorises`…), sinon `gardesRoutes.test.ts` échoue. Une route ouverte sans compte s'ajoute à la fois au filtre et à la liste du test, avec l'accord de Paul.

- Sauvegarde avant tout changement de la vraie base : elle se lance sur le Mac de Paul (`bash ~/sauvegarde-supabase/2-sauvegarder.sh`). Les sauvegardes existent et la restauration a été testée le 23/12/2026.

- Les aperçus Vercel et les postes locaux utilisent la base de production (dit en tête de `src/lib/envoiGardeFou.ts`). Un essai sur une branche écrit dans les vraies données.
- `supabaseAdmin` contourne toutes les règles d'accès : chaque route qui l'utilise doit vérifier elle-même le rôle et l'établissement (`roleDenied`, `etabAccessDenied`, `adminAppelant`). Le filtre global vérifie seulement que la personne est connectée.
- Un appel serveur fait avec `fetch` au lieu de `fetchApi` part sans jeton et reçoit 401.
- Une nouvelle page non déclarée dans `rbac.ts` est invisible pour tout le monde sauf les administrateurs.
- Ne pas ajouter dans `ROUTE_ACCESS` une règle de rôle plus longue qu'une règle de permission : elle ferait ignorer une permission retirée sur la fiche (commentaire dans `rbac.ts`).
- Le crochet `pre-push` ne s'active qu'après `git config core.hooksPath .githooks` sur chaque poste ; il ne lance pas les tests et ne protège que `main`.
- Le jeton de la tablette est signé avec la clé serveur de la base : changer cette clé déconnecte toutes les personnes identifiées sur les tablettes.
- Le code tablette existe en deux colonnes (haché et lisible) : ne jamais renvoyer ces colonnes au navigateur hors de `/api/tablette/code`.
- Huit fonctions d'aide restent appelables sans connexion, exprès : sans elles, un visiteur recevrait une erreur au lieu de zéro ligne. Ne pas les « fermer » par zèle.
- Tout nouveau réglage s'ajoute au catalogue `src/lib/parametres.ts`, sinon Paramètres ne le montre pas ; le test `parametres.test.ts` contrôle le catalogue.
- Ne pas redéfinir de couleurs dans une page. `CLAUDE.md` contient deux descriptions de la charte ; c'est `charte.ts` qui fait foi.
- `src/components/NavBar.tsx` est un reste de l'ancienne navigation (encore importé par un seul écran) ; la navigation actuelle est dans `src/components/layout/`.
- Les pages `/login`, `/session` et `/installer` gardent des styles écrits à la main, pas ceux de la charte.

## Liens avec les autres domaines

- Tous les domaines : gardes de page et de route, `fetchApi`, charte, mise en page, catalogue des paramètres.
- Équipe et planning : fiche employé (rôle, exceptions de droits, code tablette, lien avec le compte), journal d'activité, badgeuse de `/tablette` (`/api/pointage`).
- Réservations : seules routes réellement publiques ; modèle des écrans de réglages (`/reservations/reglages`).
- Réservations, étiquettes et préférences du client (26/12/2026, à relire par la discussion Sécurité ; détail dans `4-reservations-clients.md`) :
  - nouvelle clé `reservations_etiquettes` de `etablissement_params` (catalogue des étiquettes, sans donnée de client), écrite par `/api/reservations/etiquettes` avec garde de version. À vérifier : si les règles d'accès de cette table laissent un compte connecté y lire ou y écrire depuis le navigateur, un équipier pourrait contourner la case « réservée » ;
  - deux colonnes de `reservation_clients`, `tables_preferees` et `plats_habituels` : migration `20261226100000_reservation_clients_preferences.sql` **appliquée le 24/12/2026** avec l’accord de Paul, à relire par la discussion Sécurité, retour arrière prêt ; droits de la table inchangés ;
  - les tables `reservation_telephonie` et `reservation_appels`, la fonction `noter_appel_reservation` et la route ouverte `POST /api/public/appels` (code secret dans l’adresse) : migration `20261228120000_reservation_appels.sql`. **Appliquée dans la vraie base le 25/12/2026 et branche fusionnée dans `main` le même jour, sur demande expresse de Paul, sans sauvegarde préalable ni relecture de la Sécurité (« pour cette fois ») : sauvegarde à faire par Paul à son retour, relecture Sécurité à faire après coup.** Contrôlé après coup : accès activés sans aucune règle, aucun droit pour les visiteurs ni les comptes connectés, fonction réservée au serveur, rien d'existant modifié. Relues une première fois le 25/12/2026 (`docs/relectures/2026-12-25-appels-ubefone.md`), défauts corrigés depuis ;
  - données des clients (25/12/2026, branche `claude/bold-babbage-hxekuh`, **à relire par la discussion Sécurité**, aucune migration) : `GET /api/reservations/conservation` (direction seulement ; rend des nombres, aucun nom) ; `DELETE /api/reservations/clients?id=` (direction seulement, borné à l'établissement, refusé s'il reste une réservation à venir ; efface la fiche, les appels notés de ce numéro et l'identité de ses réservations) ; le cadre `donnees` de la clé `reservations` de `etablissement_params` (société, adresse de contact, durée, interrupteur), écrit par la direction seulement ; la tâche de nuit `reservations-rappel` efface au-delà de la durée si l'interrupteur est allumé (éteint au départ, 500 lignes par nuit et par sorte au plus). Les deux routes publiques rendent en plus le texte d'information (société, adresse de contact, durée) : rien d'un client. Sort des sauvegardes et registre : voir « Données des clients » dans `4-reservations-clients.md` ;
  - notification d'un appel, application fermée (25/12/2026, branche `claude/bold-babbage-hxekuh`, **à relire par la discussion Sécurité**, aucune migration) : `POST /api/reservations/appels/appareil` (activer : managers et direction, par leur compte ou, sur la tablette partagée, par leur code à quatre chiffres : c'est le premier endroit où le jeton de la tablette ouvre un droit, limité à cette action ; lire et arrêter : autorisation du cahier ; n'inscrit que l'appareil déjà abonné sous le compte de l'appelant) ; nouvelle clé `reservations_appels_appareils` de `etablissement_params` (compte et empreinte de l'adresse d'envoi, pas de donnée de client) ; envoi par `alerteAppel.ts` depuis la route ouverte des appels et depuis l'essai, avec le compte recontrôlé à chaque appel ; contenu : nom, numéro, statut et fréquence (ces deux derniers ajoutés par Paul le 25/12/2026, après la relecture qui disait « nom et numéro »), visible écran verrouillé ; aucun nom ni numéro dans les journaux. À vérifier : si un compte connecté peut écrire cette clé depuis le navigateur, il peut y inscrire son propre appareil sans passer par la route (il lui faut quand même le cahier pour recevoir) ;
  - la table `reservation_historique`, son déclencheur `reservations_historique` et deux colonnes de `reservation_journal` (`contenu`, `par`) : migration `20261228140000_reservations_historique.sql` **préparée, pas appliquée**. Accès activés sans aucune règle, lecture et ajout pour le serveur seulement ; aucune donnée personnelle dans l’historique, mais `contenu` garde le texte des messages envoyés aux clients. Lue par `GET /api/reservations/historique`. À relire par la discussion Sécurité ;
  - routes connectées, bornées à l'établissement, sous l'autorisation du cahier : `GET /api/reservations/etiquettes` (filtré selon le rôle), `PUT /api/reservations/etiquettes` et `POST /api/reservations/etiquettes/renommer` (managers et direction), `GET /api/reservations/carte` (nom et type des plats, aucun prix) ;
  - `GET /api/reservations/clients` rend davantage à qui a le cahier, équipiers compris : 50 réservations au lieu de 10, avec table, zone, date de prise et nom de qui l'a prise, plus les noms des tables du plan. Le PATCH accepte la langue ;
  - un équipier ne reçoit jamais une étiquette d'une catégorie réservée ni hors catalogue ; il peut désormais poser et retirer celles des catégories ouvertes. La fiche lui dit seulement qu'il en existe d'autres (`etiquettes_masquees`, oui ou non).
- Réservations, propositions de clients et allergies (24/12/2026, **à relire par la discussion Sécurité avant mise en ligne** ; détail dans `4-reservations-clients.md`) :
  - nouvelle route `POST /api/reservations/clients/propositions`, ouverte à toute l'équipe du cahier, équipiers et tablette compris. Elle rend nom, prénom, civilité, numéro, e-mail, nombre de venues, « bloqué », étiquettes VIP et Allergies de 6 clients au plus de l'établissement, à partir de 3 lettres ou 4 chiffres. Avant, un équipier ne lisait une fiche que par son numéro entier ou depuis une réservation. Ni page suivante, ni total, texte cherché dans le corps de la demande, rien de personnel dans les journaux. Il n'y a pas de limite au nombre de demandes : à décider ;
  - la catégorie « Allergies et restrictions alimentaires » n'est plus réservée dans le catalogue de départ, à la demande de Paul : une donnée de santé est donc vue et modifiable par toute l'équipe du cahier. « Avertissement » reste réservé aux managers et à la direction ;
  - nouveau réglage `habitues` dans la clé `reservations` de `etablissement_params` (noms, nombres de venues, couleurs ; aucune donnée de client), écrit par managers et direction. Aucun changement de base.
- Réservations, prise enrichie (**appliquée en production le 25/12/2026 sans la relecture de la discussion Sécurité**, étape que Paul a accepté de passer pour cet ajout : relecture à faire après coup ; détail dans `4-reservations-clients.md`) :
  - quatre colonnes ajoutées sur `reservations` : `etiquettes` (text[], 10 au plus), `couleur` (text, palette), `option_jusqu_au` (timestamptz), `zone_souhaitee` (text, zone demandée par le client). Migration `20261227100000_reservations_etiquettes_couleur_option.sql` **appliquée**, ajout pur, rejouable, retour arrière prêt ; aucun changement de règle d'accès ni de droit ;
  - vérifié en base le 25/12/2026 : protection par ligne active et aucune règle, donc aucune ligne lisible depuis le navigateur. Si une règle de lecture était ajoutée un jour, un équipier y verrait les étiquettes d'une catégorie réservée, filtrées seulement par les routes ;
  - `GET /api/reservations` rend en plus, par client de la semaine : venues d'avant et étiquettes VIP (filtrées selon le rôle). La page de suivi publique lit la limite d'option mais ne la rend pas ;
  - les accords e-mail et SMS (`optin_*`, colonnes existantes) peuvent maintenant être notés ou retirés depuis la prise de réservation, par toute l'équipe du cahier ;
  - la clé `reservations_etiquettes` gagne la famille `reservations` ; `POST /api/reservations/etiquettes/renommer` peut écrire sur `reservations` (managers et direction).
- Réservations, changement de table (24/12/2026, **à relire par la discussion Sécurité avant mise en ligne** ; détail dans `4-reservations-clients.md`) :
  - nouvelle route `POST /api/reservations/tables`, connectée, bornée à l'établissement, sous l'autorisation du cahier (équipiers et tablette compris), comme la modification d'une réservation. Elle n'écrit que `table_label`, `zone` et la trace (`updated_by`, `updated_at`) d'une ou deux réservations d'une même journée, et seulement si elles sont encore dans l'état montré à l'écran ;
  - un refus peut citer le nom, les couverts et l'heure de qui occupe la table : ce que le cahier montre déjà aux mêmes personnes. Aucun e-mail, aucun changement de base ni de règle d'accès.
- Achats et stock, Cuisine : actions signées par l'employé de la tablette ; montants cachés sur la tablette.
- Pilotage et ventes : permissions `performances.*` ; widget du chiffre d'affaires ; analyses de `/api/claude/insights`.
- Tâches automatiques de tous les domaines : garde `cronAuth.ts` et déclaration dans `vercel.json`.

## Routes fermées le 25/12/2026 (branche `claude/affectionate-fermi-1lsc0x`, pas encore en ligne)

Avant, tout compte connecté pouvait les appeler. Aucun changement de base.

| Route | Désormais |
|---|---|
| `/api/claude` | Administrateurs |
| `/api/claude/insights` | Responsables de l'établissement demandé, qui voient les montants ; jamais la tablette |
| `/api/devis/pdf`, `/api/factures/pdf` | Responsables, et seulement pour un document de leur établissement |
| `/api/recettes/[id]/sell-price` | Droit de modifier les fiches et de voir les montants ; prix contrôlé |
| `/api/catalogue/fiches` (GET), `/pdf`, `/pairings` (GET), `/api/recettes/pdf` | Permission du catalogue (`operations.recettes`), comme l'écran |
| `/api/catalogue/fiches/update`, `/pairings` (POST, DELETE), `/api/popina-catalogue` (POST, PATCH), `/api/popina-catalogue/doses` | Permission de modifier les fiches (`operations.edit_recettes`), comme les boutons de l'écran |
| `/api/popina-catalogue` (GET), `/api/popina-catalogue/recipes` | Qui voit les montants ; jamais la tablette |
| `/api/stock/auto-doses`, `/api/ingredients/bulk-pack`, `/api/ventes/pdf` | Responsables |
| `/api/ventes/articles/import` | Responsables de l'établissement visé |
| `/api/invoices/detect`, `/api/parsers/analyze` | Administrateurs, comme la page Factures |
| `/api/commandes/session-lignes` | Commande d'un établissement de l'appelant ; prix rendus seulement à qui voit les montants |
| `/api/tablette/code` | Un manager seulement pour une personne de ses établissements |

Choix à connaître : le catalogue de salle rend toujours le prix de vente des plats à toute l'équipe (c'est le prix de la carte, l'écran le montre). Les fiches et le catalogue ne sont pas bornés à un établissement : les recettes sont partagées par le groupe. Sans écran qui les appelle : `/api/claude`, `/api/claude/insights`, `sell-price`, `popina-catalogue` (GET), `popina-catalogue/recipes`, `bulk-pack`, `articles/import`, `parsers/analyze`, `ventes/pdf` ; à supprimer un jour, avec l'accord de Paul.

Non relu : le contrôle propre des routes de congés, planning, clôture et réservations (elles en ont un).

## À vérifier (ce dont tu n'es pas sûr)

- `20261223220000_rangement_droits.sql` (58 fonctions et deux tables de secours fermées aux visiteurs) : le message de commit et l'en-tête disent « préparée, non appliquée », à n'appliquer qu'avec l'accord du gérant. Je n'ai pas regardé la base : son état réel en production est à confirmer.
- L'application réelle en production des migrations du 22/12/2026 est affirmée par les messages de commit, non contrôlée en base.
- Les deux comptes « tablette » (un par restaurant, rôle équipier) ne se voient pas dans le code : ce sont des données. Le code confirme seulement que la tablette garde les droits de son compte.
- Dossiers `pizzas` et `pizza-photos` : aucun envoi de fichier ne les utilise dans le code actuel (seule mention : la lecture de photos pour les PDF de pizzas). Le dossier `pizzas` est noté « vide » dans la migration du 22/12. À confirmer avant toute fermeture ; `ingredients` et `recipe-images` servent, eux, par lien public.
- Le dossier `public` utilisé par `/settings/etablissements/new` pour le logo : existence et droits non vérifiés.
- `AUDIT.md` (29/09 et 23/11/2026) signale des points de sécurité dont je n'ai pas trouvé la clôture : protection « mots de passe compromis » désactivée, mise à jour majeure de Next en attente avec des failles connues.
- `CLAUDE.md` annonce Next.js 16 ; `package.json` est en Next 15. Il donne aussi #999 pour le gris alors que `charte.ts` utilise #6f6a61.
- La branche distante `origin/claude/outils-supabase-playwright` (un commit du 21/12/2026, non fusionné) contient 44 fichiers : deux guides d'usage de Supabase pour l'assistant (`.agents/skills/`, liens dans `.claude/skills/`), un fichier `.mcp.json` qui déclare un navigateur de test Playwright, et `skills-lock.json`. Aucun code de l'appli, aucune clé. Décision de fusion à prendre.
- `.claude/worktrees/bold-wu` est enregistré dans le dépôt comme un lien vers un autre commit : reste probable d'une session, utilité à confirmer.
- Les tâches `pg_cron` côté base (citées dans `AUDIT.md`) ne sont pas décrites dans le dépôt.

## Vérifié dans la vraie base le 23/12/2026 (lecture seule, à la passation)

- Aucune des 136 tables du schéma public n'est sans règles d'accès, et aucune règle de lecture ou d'écriture n'est ouverte à tous.
- 110 tables gardent un droit de lecture accordé aux visiteurs : elles ne sont protégées que par leurs règles d'accès.
- 8 fonctions restent appelables sans connexion ; le rangement des droits (`20261223220000`) est donc bien appliqué, contrairement à ce que dit son message de commit.
- Dossiers de fichiers : `catalogue-fiches`, `event-documents`, `email-invoices`, `reception-documents` privés ; `ingredients`, `recipe-images`, `pizzas`, `pizza-photos` publics.
- Historique des migrations : 180 entrées en base, la dernière du 23/12 (réservations), contre 218 fichiers dans le dépôt.
