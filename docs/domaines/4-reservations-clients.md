# Réservations et clients

## En une phrase

Le cahier de réservations de Bello Mio (prises au téléphone, sur place ou en ligne), son fichier de clients reconnus par leur numéro, la page publique de réservation et le suivi par le client ; construit pour remplacer Zenchef, et à côté de lui l'ancien carnet de clients de l'événementiel (`/clients`).

## Pages

| Adresse | À quoi elle sert | Qui y a accès (vérifié dans le code) |
|---|---|---|
| `/reservations` | Le cahier : journée midi/soir lue par créneau, prise de réservation, onze états, plan de salle à côté de la liste, fiche client, message et proposition d'horaire. Se relit seul toutes les 30 secondes. | Autorisation « Cahier de réservations » (`salle.reservations`). Accordée par défaut à toute l'équipe, retirable sur la fiche employé. Le menu ne montre pas l'entrée pour Piccola Mia. |
| `/reservations?reglage=atelier` | Atelier de dessin des plans de salle, ouvert dans le cahier. | Managers et direction. |
| `/reservations/reglages` | Réglages du cahier en sous-menus par sujet (horaires, créneaux, places et jardin, zones, prise, exceptions, en ligne, téléphone, plans, fichier clients) : liste à gauche dès 1000 px, pilules en dessous ; à droite les cadres du sujet choisi, chacun avec son bouton « Enregistrer ». `?reglage=<clé>` ouvre le sous-menu (la clé d'un cadre mène à son sous-menu). Les saisies en attente sont gardées d'un sous-menu à l'autre. | Autorisation du cahier ET rôle manager ou direction (page et serveur). |
| `/reservations/import-clients` | Reprise du fichier clients de Zenchef (CSV lu dans le navigateur, envoyé par lots). Ouvert depuis Paramètres. | Direction seulement (`group_admin`), page et serveur. |
| `/reserver?etab=<slug>` | Page publique de réservation, sans menu ni connexion, prévue pour une iframe du site. Non indexée par les moteurs de recherche. | Tout le monde, mais fermée tant que le réglage « ouvert » n'est pas activé. |
| `/reserver/suivi?r=<jeton>` | Le client voit sa réservation, l'annule, la reconfirme, accepte ou refuse un nouvel horaire. | Qui tient le lien secret reçu par e-mail. |
| `/clients` | Carnet clients de l'événementiel (table `clients`, sans rapport avec le fichier du cahier). Écran ancien, peu retouché depuis mars 2026. | Page : direction seulement. Voir « À vérifier ». |

`/clients/factures` appartient au domaine événementiel.

## Routes serveur

Toutes les routes `/api/reservations/**` exigent une connexion et l'autorisation du cahier (`accesReservations` dans `acces.ts`), et sont bornées à l'établissement en cours.

| Route | Rôle |
|---|---|
| `/api/reservations` (GET, POST, PATCH, DELETE) | Lit la période (réservations, places, réglages, plan, équipe, journal), crée, modifie, change d'état, supprime. Envoie l'e-mail de confirmation quand la règle le dit. Le PATCH refuse (409) d'écraser un état changé entre-temps. |
| `/api/reservations/reglages` (GET, PUT) | Réglages. Écriture réservée aux managers et à la direction, cadre par cadre, avec refus (409) si un autre poste a changé le même cadre. Note qui a changé quoi (prénom seulement). |
| `/api/reservations/plan` (PUT) | Remplace les plans de salle (managers, direction). Suit les renommages de tables dans les réservations à venir ; refuse de retirer une table encore réservée. |
| `/api/reservations/jardin` (POST) | Rouvrir le jardin malgré la pluie pour un service, ou revenir dessus (managers, direction). |
| `/api/reservations/clients` (GET, PATCH) | Fiche client du cahier. Bloquer et étiquettes : managers et direction seulement. |
| `/api/reservations/clients/import` (POST) | Import Zenchef, direction seulement, 500 fiches au plus par appel, chaque fiche revalidée. |
| `/api/reservations/message` (POST) | Message libre de l'équipe au client, par e-mail (500 caractères). |
| `/api/reservations/proposition` (POST, DELETE) | Proposer un nouvel horaire par e-mail, ou retirer la proposition. |
| `/api/public/reservations` (GET, POST) | **Sans connexion.** Horaires libres et dépôt d'une demande en ligne. |
| `/api/public/reservations/suivi` (GET, POST) | **Sans connexion.** Suivi par le client, sur présentation du jeton. |
| `/api/cron/reservations-rappel` (GET) | Rappel de la veille (voir « Tâches automatiques »). |

Fichiers partagés, sans adresse propre : `acces.ts` (droits, lecture et écriture des réglages, plan, météo), `courriel.ts` (envois et journal), `clients.ts`, `journal.ts`, `lignes.ts`, et côté public `verrou.ts`, `essais.ts`.

### Comment les deux routes publiques sont protégées

`src/middleware.ts` exige une connexion sur tout `/api`, sauf une liste blanche. Les deux chemins publics y figurent en chemin exact (rien d'autre sous `/api/public` ne passe).

- **Demande en ligne** : fermée par défaut. Établissement inconnu, inactif ou fermé : même réponse `{ ouvert: false }`. La lecture ne rend que des horaires (jamais un nom, une table ou un nombre de couverts pris). Chaque demande est contrôlée, puis comptée par adresse de connexion, numéro et e-mail (10, 5 et 5 essais sur dix minutes ; la base ne garde que des empreintes, effacées au bout d'un jour). Dernier filet : 20 demandes en ligne au plus sur dix minutes par établissement. Un numéro ne peut pas réserver deux fois le même service.
- **Verrou** : avant d'écrire, la route prend un bail de 30 secondes en base (table `reservation_verrous`), un seul par établissement et par journée, pour que deux demandes simultanées ne prennent pas la même table. Elle relit tout sous verrou et revérifie le bail juste avant d'écrire.
- **Suivi** : jeton secret (un identifiant tiré au hasard par le serveur) envoyé seulement dans l'e-mail du client, jamais rendu au cahier. Jeton inconnu, mal formé ou périmé (30 jours après le repas) : même réponse 404. La page ne rend que prénom, date, heure, nombre de personnes, état. Essais comptés par adresse de connexion (30 sur dix minutes). Le jeton est renouvelé quand l'adresse e-mail de la réservation change. La page de suivi fonctionne même quand la réservation en ligne est fermée.

## Tables et fonctions de la base

Aucune de ces tables n'est lisible depuis le navigateur : sécurité par ligne activée sans aucune règle, tout passe par le serveur (clé de service).

| Nom | Rôle | Lue / écrite par |
|---|---|---|
| `reservations` | Une ligne par réservation : jour, heure, service, couverts, zone, table, état, origine, notes, jeton de suivi, nouvel horaire proposé. | `/api/reservations/**`, routes publiques, tâche du rappel |
| `reservation_clients` | Fichier clients du cahier, une fiche par numéro et par établissement. | `/api/reservations`, `/clients`, `/clients/import` ; la route publique ne fait qu'y retrouver un identifiant |
| `reservation_journal` | Trace des e-mails partis et des gestes du client. Son index unique empêche un double envoi (demande, confirmation, rappel). | `courriel.ts`, `journal.ts`, suivi public, rappel |
| `reservation_verrous` | Bail court de la réservation en ligne. | `verrou.ts` |
| `reservation_essais` | Empreintes des essais des visiteurs. | `essais.ts` |
| `etablissement_params` | Clé `reservations` : tous les réglages du cahier. Clé `reservations_plan` : les plans de salle (salles, tables, décor, groupes, ordre d'attribution, tables bloquées). | `acces.ts`, `/reglages`, `/plan`, `/jardin` |
| `objectifs` | Places à l'abri et au jardin (`capacite_salle`, `capacite_midi`, `capacite_jardin`) : une seule valeur partagée avec le taux de remplissage. | `acces.ts` (lecture), `/reglages` (écriture si changées à l'écran) |
| `meteo_daily` | Prévisions par jour et service, colonne `maj` (date de prise). | Lecture seule, `lirePrevisions` |
| `etablissements`, `employes`, `profiles` | Nom, slug, jours de fermeture ; prénoms de l'équipe (« pris par », « mis à jour par »). | Lecture seule |
| `clients` | Ancien carnet de l'événementiel. | `/clients`, devis, factures clients, `EventForm` : en direct depuis le navigateur |
| `prendre_verrou_reservation`, `rendre_verrou_reservation` | Fonctions du bail. | Serveur seulement |
| `noter_essais_reservation` | Note et compte les essais. | Serveur seulement |

Migrations : `supabase/migrations/20261223100000_reservations.sql`, `…150000_reservations_etats.sql`, `…180000_reservations_jardin_souhaite.sql`, `20261224120000_reservations_en_ligne.sql`, `…140000_reservations_suivi.sql`, `…160000_meteo_maj.sql`, `…180000_reservation_clients_import.sql`, `20261225100000_reservations_messages.sql`. Toutes sont écrites en ajout pur et rejouables.

### Données personnelles stockées

- Dans `reservations` : nom, prénom, civilité, téléphone, e-mail, notes libres.
- Dans `reservation_clients` : nom, prénom, civilité, téléphone, e-mail, note, étiquettes, langue, « bloqué », « déjà pas venu », nombre de venues, accords pour les e-mails et les SMS d'information avec leur date.
- Volontairement non repris de Zenchef : date de naissance, allergies, coordonnées professionnelles, société.
- Qui lit : toute personne qui a l'autorisation du cahier, pour son établissement seulement. Le public ne lit jamais une fiche. Les comptes rendus et journaux d'erreur sont écrits sans nom ni adresse.
- Aucune purge automatique des réservations ni des fiches n'existe dans le code (seuls les essais et les verrous s'effacent).

## Tâches automatiques

- `/api/cron/reservations-rappel`, tous les jours à 09:00 UTC (`vercel.json`), protégée par `CRON_SECRET`. Pour chaque établissement dont le réglage « rappel » est actif : e-mail aux réservations confirmées du lendemain qui ont une adresse, puis passage à l'état « à reconfirmer ». Un seul rappel par réservation ; pas de rappel pour une réservation prise depuis moins de douze heures ; s'arrête d'elle-même si le temps manque et reprend sans doublon.
- Dépendance : la tâche météo (`/api/meteo?action=fetch`, 07:00 UTC, autre domaine) alimente la règle « jardin fermé quand la pluie est annoncée ».

## Fichiers clés

- Règles pures (sans base ni écran) : `src/lib/reservations.ts` (états, réglages et leurs valeurs de départ, ouverture, jardin `jardinDu`, alertes), `reservationsDispo.ts` (moteur de disponibilité en ligne), `reservationsPlan.ts` (plans, `proposerTables`, plan de départ `PLAN_BELLO_MIO`), `reservationsPublic.ts` (contrôle des demandes, textes des e-mails, lien de suivi), `reservationsEchanges.ts` (message, proposition, fiche client), `reservationsImport.ts` (import Zenchef), `reservationsReglages.ts` (brouillons des cadres).
- Composants : `src/components/reservations/Cahier.tsx` (écran principal), `Reglages.tsx` et `CadreReglage.tsx`, `AtelierPlan.tsx`, `PlanSalle.tsx`, `FicheClientCahier.tsx`, `FenetresEchanges.tsx`, `ImportClients.tsx`, `ReserverEnLigne.tsx`, `SuiviReservation.tsx`, `commun.tsx`.
- Communs : `src/components/ui/MenuFlottant.tsx` et `src/lib/menuFlottant.ts` (menu de la pastille d'état), `src/lib/sortieGardee.ts` (question « Quitter sans enregistrer ? »).
- Tests (`src/lib/__tests__`) : `reservations`, `reservationsDispo`, `reservationsEchanges`, `reservationsImport`, `reservationsJardin`, `reservationsMenu`, `reservationsPublic`, `reservationsReglagesCadres`, `reservationsSuivi`, `sortieGardee`.

## Décisions prises et pourquoi

Tout le cahier a été écrit le 23/12/2026 (27 commits ce jour-là, par des sessions Claude) ; les dates ci-dessous sont celles inscrites dans les fichiers.

- 23/12/2026 : construire un cahier interne pour remplacer Zenchef (coût annuel cité dans la migration), Bello Mio d'abord.
- 23/12/2026 : aucune lecture des tables depuis le navigateur, parce qu'elles portent des données personnelles.
- 23/12/2026 : toute l'équipe a le cahier par défaut, car tout le monde prend des réservations au téléphone.
- 23/12/2026 : onze états, arrêtés avec la direction d'après ceux de l'ancien outil ; six tranches de durée de table.
- 23/12/2026 : au téléphone le cahier prévient mais ne refuse pas ; seul le moteur en ligne refuse.
- 23/12/2026 : places à l'abri et au jardin gardées dans Objectifs, pour une seule valeur partagée avec le taux de remplissage.
- 23/12/2026 : une seule règle pour le jardin (`jardinDu`) : ouvert, fermé ou selon la saison, plus fermeture sur pluie annoncée. Une prévision absente ou vieille de plus de 36 heures est ignorée, pour qu'une tâche météo en panne ne ferme pas le jardin.
- 23/12/2026 (les fichiers portent la date du 24) : réservation en ligne **fermée par défaut** (`enLigneDefaut` : `ouvert`, `emails` et `rappel` à faux ; 31 jours d'avance, 30 minutes de délai, confirmation automatique jusqu'à 6 couverts, au-delà la demande reste en attente).
- 23/12/2026 : aucune fiche client n'est créée depuis le site ; un habitué est seulement reconnu par son numéro.
- 23/12/2026 : import Zenchef rejouable sans doublon ; une fiche créée ou corrigée dans le cahier garde son nom et sa note.
- 23/12/2026 : réglages en page de cadres avec un bouton par cadre, plutôt qu'un long volet.
- 23/12/2026 : à la demande de Paul, la page de réglages passe en sous-menus par sujet (14 cadres, `SUJETS_REGLAGES` et `CADRES_REGLAGES`) ; les traces des cinq anciens cadres (`ANCIENS_CADRES`) restent lues, et un onglet resté sur l'ancienne version est refusé (409) avec la consigne de recharger.
- 25/12/2026 : message libre et proposition d'horaire ; l'échec d'un e-mail ne défait jamais une réservation.
- Aucun numéro de téléphone du restaurant n'est écrit dans le code : il se saisit dans les réglages.

## Pièges à éviter

- **`NEXT_PUBLIC_SITE_URL`** : sans cette variable (en https), aucun lien de suivi n'est fabriqué, aucun rappel ne part, et la proposition d'horaire est refusée. Les e-mails de confirmation partent alors sans lien.
- **Autres variables** : `RESEND_API_KEY` (sans elle aucun e-mail ne part), `RESEND_FROM` (sinon une adresse d'expéditeur par défaut écrite dans `courriel.ts`), `CRON_SECRET` (sans elle le rappel ne tourne pas), `SUPABASE_SERVICE_ROLE_KEY` (sert aussi de secret aux empreintes des essais).
- Hors production (aperçu Vercel, poste local), les e-mails ne partent que vers le domaine interne (`envoiGardeFou.ts`) : un essai vers une adresse extérieure répond « non envoyé », ce n'est pas une panne.
- Le code tolère des migrations non appliquées (jeton, journal, proposition, colonnes d'import) : l'écran marche « comme avant » et certaines fonctions répondent 409. Un comportement étrange peut donc venir d'une migration manquante.
- Les réglages ne s'écrivent que par `ecrireReglages` (garde de version) ; ne jamais faire un upsert direct sur `etablissement_params` pour la clé `reservations`.
- Le plan de salle montré tant qu'aucun n'est enregistré est un plan de départ écrit dans le code, pas une donnée de la base.
- Le jeton ne doit jamais sortir vers le cahier : passer par `lignes.ts` pour lire une réservation.
- Le PUT du plan n'est pas une transaction : il défait à la main en cas d'échec.
- Supprimer une réservation est permis à toute personne qui a le cahier (pas de contrôle manager dans le DELETE).
- `src/lib/origineSite.ts` n'est pas utilisé par les réservations (il sert aux invitations d'accès) ; les réservations utilisent `origineLiens`, plus strict, sans repli.
- Une adresse de contact est écrite en dur dans `reservationsPublic.ts` (réponse aux e-mails, messages de refus) : la changer demande une modification du code.
- `reservation_clients` (cahier) et `clients` (événementiel) sont deux fichiers séparés, sans lien entre eux.

## Liens avec les autres domaines

- **Pilotage / Objectifs** : places partagées (table `objectifs`).
- **Météo** : `meteo_daily` pour le jardin.
- **Équipe et accès** : autorisation `salle.reservations`, rôles, prénoms des employés.
- **Paramètres** : catalogue `src/lib/parametres.ts` (cadres des réglages, import clients).
- **Événementiel** : `/clients` et la table `clients` servent aux devis, factures clients et événements.
- **Site internet** : `/reserver` est prévue pour être posée en iframe sur le site du restaurant.
- **Communs** : garde de sortie (`sortieGardee.ts`) appelée par les menus, la recherche, le changement d'établissement.

## À vérifier (ce dont tu n'es pas sûr)

- **Migrations appliquées en production ?** Non vérifié (aucun accès à la base). Trois fichiers sont datés des 24 et 25/12/2026 alors que leurs commits sont du 23/12/2026.
- **Réservation en ligne ouverte en production ?** Le code la ferme par défaut ; la valeur réellement enregistrée dans les réglages n'a pas été lue.
- **`NEXT_PUBLIC_SITE_URL`, `RESEND_API_KEY`, `CRON_SECRET` réglées sur Vercel ?** Non vérifié. `NEXT_PUBLIC_SITE_URL` n'est pas dans la liste des variables de `CLAUDE.md`.
- **Iframe** : aucun en-tête propre à l'intégration en iframe n'a été trouvé dans `next.config` ni dans le middleware ; l'intégration réelle sur le site n'a pas été vérifiée.
- **Import Zenchef fait ?** Inconnu. Zenchef est-il encore en service en parallèle ? Inconnu.
- **Piccola Mia** : le menu cache le cahier, et le plan de départ est celui de Bello Mio ; rien dans les routes n'interdit pourtant un autre établissement. Usage voulu à confirmer.
- **Durée de conservation** des réservations et des fiches clients : aucune règle dans le code ; à décider (obligation de protection des données). Aucune mention d'information du client n'a été trouvée sur la page publique.
- **Accords SMS** : repris à l'import, mais aucun envoi de SMS n'existe dans le code.
- **`/clients`** : la page n'ouvre qu'à la direction, alors que `src/lib/rbac.ts` l'annonce aux managers ; la table `clients` est lisible par tout compte connecté (règle de la migration de mars 2026). À trancher.
- **`menuFlottant.ts`** annonce un test `menuFlottant.test.ts` qui n'existe pas ; le placement est testé dans `reservationsMenu.test.ts`.
- **Branche `origin/fidelite-clients`** (un commit du 27/11/2026, non fusionné) : page `/fidelite` « Programme de fidélité » de Piccola Mia, en lecture seule, pour managers et admins ; elle lit une base extérieure par `/api/fidelite/[fn]` sans rien copier, et attend trois variables (`FIDELITE_SUPABASE_URL`, `FIDELITE_SUPABASE_ANON_KEY`, `FIDELITE_JETON`). Six fichiers, 288 lignes. Abandonnée ou en attente : inconnu.

## Vérifié dans la vraie base le 23/12/2026 (lecture seule, à la passation)

- Les tables `reservations`, `reservation_clients`, `reservation_journal`, `reservation_verrous` existent, ainsi que les trois colonnes de proposition d'horaire : les migrations sont appliquées.
- 2 réservations et 1 fiche client en base : le cahier n'est pas encore en service réel.
- Non regardé : si la réservation en ligne est ouverte dans les réglages, et les variables réglées chez l'hébergeur.
