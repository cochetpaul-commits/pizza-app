# Réservations et clients

## En une phrase

Le cahier de réservations de Bello Mio (prises au téléphone, sur place ou en ligne), son fichier de clients reconnus par leur numéro, la page publique de réservation et le suivi par le client ; construit pour remplacer Zenchef, et à côté de lui l'ancien carnet de clients de l'événementiel (`/clients`).

## Pages

| Adresse | À quoi elle sert | Qui y a accès (vérifié dans le code) |
|---|---|---|
| `/reservations` | Le cahier : un service à l'écran (midi ou soir), lu par créneau, onglets qui filtrent, recherche dans la journée, prise de réservation, onze états, plan de salle à côté de la liste (plein écran sur iPad debout et téléphone), fiche client, message et proposition d'horaire, feuille de service à imprimer (bouton au bas de la liste). Se relit seul toutes les 15 secondes et dès que la connexion revient. | Autorisation « Cahier de réservations » (`salle.reservations`). Accordée par défaut à toute l'équipe, retirable sur la fiche employé. Le menu ne montre pas l'entrée pour Piccola Mia. |
| `/reservations?reglage=atelier` | Atelier de dessin des plans de salle, ouvert dans le cahier. | Managers et direction. |
| `/reservations/reglages` | Réglages du cahier en sous-menus par sujet (horaires, créneaux, places et jardin, zones, prise, exceptions, en ligne, téléphone, plans, étiquettes, habitués, fichier clients) : liste à gauche dès 1000 px, pilules en dessous ; à droite les cadres du sujet choisi, chacun avec son bouton « Enregistrer ». `?reglage=<clé>` ouvre le sous-menu (la clé d'un cadre mène à son sous-menu). Les saisies en attente sont gardées d'un sous-menu à l'autre. | Autorisation du cahier ET rôle manager ou direction (page et serveur). |
| `/reservations/appels` | Les appels reçus depuis quatorze jours et ceux à rappeler (25/12/2026), voir « Qui appelle ». | Toute personne qui a le cahier. |
| `/reservations/statistiques` | Statistiques du cahier (25/12/2026), voir la section du même nom. | Managers et direction qui ont le cahier. |
| `/reservations/clients` | Fichier clients (23/12/2026) : nombre de fiches, recherche (nom, prénom, numéro, e-mail), filtres Tous, Les plus fidèles, Bloqués, Accord e-mails, liste par pages de 50, ouverture de la fiche, bouton « Nouveau client ». Tableau sur grand écran, cartes sur tablette et téléphone. Lien depuis le cahier, Paramètres et le sous-menu « Fichier clients » des réglages. | Autorisation du cahier ET rôle manager ou direction (page et serveur). Un équipier garde seulement la fiche ouverte depuis une réservation. |
| `/reservations/import-clients` | Reprise du fichier clients de Zenchef (CSV lu dans le navigateur, envoyé par lots). Ouvert depuis Paramètres. | Direction seulement (`group_admin`), page et serveur. |
| `/reserver?etab=<slug>` | Page publique de réservation, sans menu ni connexion, prévue pour une iframe du site. Non indexée par les moteurs de recherche. | Tout le monde, mais fermée tant que le réglage « ouvert » n'est pas activé. |
| `/reserver/suivi?r=<jeton>` | Le client voit sa réservation, l'annule, la reconfirme, accepte ou refuse un nouvel horaire. | Qui tient le lien secret reçu par e-mail. |
| `/clients` | Carnet clients de l'événementiel (table `clients`, sans rapport avec le fichier du cahier). Écran ancien, peu retouché depuis mars 2026. | Page : direction seulement. Voir « À vérifier ». |

`/clients/factures` appartient au domaine événementiel.

## Routes serveur

Toutes les routes `/api/reservations/**` exigent une connexion et l'autorisation du cahier (`accesReservations` dans `acces.ts`), et sont bornées à l'établissement en cours.

| Route | Rôle |
|---|---|
| `/api/reservations` (GET, POST, PATCH, DELETE) | Lit la période (réservations, places, réglages, plan, équipe, journal), crée, modifie, change d'état, supprime (DELETE : managers et direction seulement). Envoie l'e-mail de confirmation quand la règle le dit. Le PATCH refuse (409) d'écraser un état changé entre-temps. |
| `/api/reservations/tables` (POST) | Changer une réservation de table, interchanger deux réservations, ou revenir en arrière (24/12/2026), pour toute l'équipe du cahier. N'écrit que la table et la zone, vérifie l'état attendu (409), n'envoie aucun e-mail. Voir « Glisser une réservation ». |
| `/api/reservations/reglages` (GET, PUT) | Réglages. Écriture réservée aux managers et à la direction, cadre par cadre, avec refus (409) si un autre poste a changé le même cadre. Note qui a changé quoi (prénom seulement). |
| `/api/reservations/plan` (PUT) | Remplace les plans de salle (managers, direction). Suit les renommages de tables dans les réservations à venir ; refuse de retirer une table encore réservée. |
| `/api/reservations/jardin` (POST) | Rouvrir le jardin malgré la pluie pour un service, ou revenir dessus (managers, direction). |
| `/api/reservations/clients` (GET, PATCH, POST) | Fiche client du cahier. Bloquer : managers et direction seulement. Étiquettes : filtrées et contrôlées selon le rôle (voir « Étiquettes et préférences »). Le GET rend aussi les 50 dernières réservations du cahier (zone, table, prise le, par qui), le nombre d'annulations et, pour le choix des tables, les salles du plan (`salles`, null si illisible). Le PATCH écrit aussi la langue, les tables préférées et les plats habituels. POST : créer une fiche hors réservation (managers et direction) ; un numéro déjà connu répond 409 avec la fiche existante, sans rien écrire. |
| `/api/reservations/clients/liste` (POST) | Liste du fichier clients, managers et direction seulement : 50 fiches au plus par réponse, recherche et filtre faits dans la base. Une lecture en POST, pour que ce qui est cherché ne soit pas dans l'adresse de la page ni de la route de l'appli (il figure en revanche dans l'adresse de la requête envoyée à Supabase, voir « Pièges »). |
| `/api/reservations/clients/import` (POST) | Import Zenchef, direction seulement, 500 fiches au plus par appel, chaque fiche revalidée. |
| `/api/reservations/clients/propositions` (POST) | Clients proposés pendant la saisie d'une réservation (24/12/2026), ouverte à toute l'équipe du cahier. 3 lettres ou 4 chiffres au moins, 6 fiches au plus, sans page suivante ni nombre total. Voir « Proposer un client ». |
| `/api/reservations/etiquettes` (GET, PUT) | Catalogue des étiquettes (26/12/2026). GET : filtré selon le rôle (un équipier ne reçoit pas les catégories réservées). PUT : managers et direction, catalogue entier, garde de version (409). Deux familles depuis le 27/12/2026 : `categories` (clients) et `reservations`. |
| `/api/reservations/etiquettes/renommer` (POST) | Renomme une étiquette sur les fiches (ou, avec `famille: "reservations"`, les réservations) qui la portent, par lots de 200, managers et direction. Compte rendu en nombres seulement. |
| `/api/reservations/carte` (GET) | Recherche dans la carte actuelle (touches actives de la caisse) pour les plats habituels : 20 résultats au plus, nom et type, aucun prix ni coût. |
| `/api/reservations/message` (POST) | Message libre de l'équipe au client, par e-mail (500 caractères). |
| `/api/reservations/proposition` (POST, DELETE) | Proposer un nouvel horaire par e-mail, ou retirer la proposition. |
| `/api/public/reservations` (GET, POST) | **Sans connexion.** Horaires libres et dépôt d'une demande en ligne. |
| `/api/reservations/historique` (GET, `?id=`) | L’historique d’une réservation et ses e-mails. Toute personne qui a le cahier, son établissement seulement. |
| `/api/reservations/appels` (GET, POST) | Les appels du bandeau, la liste des quatorze jours, « noté rappelé ». Toute personne qui a le cahier. |
| `/api/reservations/telephonie` (GET, POST, DELETE) | Le branchement Ubefone : état (managers, direction), adresse, essai et débranchement (direction). |
| `/api/reservations/conservation` (GET) | Direction seulement. Compte ce que la durée de conservation effacerait ; n'écrit rien, ne rend aucun nom. Branche du 25/12/2026. |
| `/api/reservations/clients` (DELETE `?id=`) | Direction seulement. Efface un client à sa demande ; refusé s'il a une réservation à venir. Branche du 25/12/2026. |
| `/api/reservations/appels/appareil` (POST) | Être prévenu ou non des appels quand l'application est fermée, pour son appareil et son compte. Activer : managers et direction. Lire et arrêter : toute personne qui a le cahier. Branche du 25/12/2026. |
| `/api/public/appels` (POST) | **Sans connexion.** Les appels envoyés par Ubefone, sur présentation du code secret de l'adresse. Ne rend rien. |
| `/api/public/reservations/suivi` (GET, POST) | **Sans connexion.** Suivi par le client, sur présentation du jeton. |
| `/api/cron/reservations-rappel` (GET) | Rappel de la veille (voir « Tâches automatiques »). |

Fichiers partagés, sans adresse propre : `acces.ts` (droits, lecture et écriture des réglages, plan, météo, `ecrireParam`), `courriel.ts` (envois et journal), `clients.ts` (lecture d'une fiche, filtrée selon le rôle), `etiquettes.ts` (lecture du catalogue), `carte.ts` (lecture de la carte), `journal.ts`, `lignes.ts`, `assises.ts` (heure d'installation), et côté public `verrou.ts`, `essais.ts`.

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
| `reservation_clients` | Fichier clients du cahier, une fiche par numéro et par établissement. | `/api/reservations`, `/clients`, `/clients/liste`, `/clients/import` ; la route publique ne fait qu'y retrouver un identifiant |
| `reservation_journal` | Trace des e-mails partis et des gestes du client. Son index unique empêche un double envoi (demande, confirmation, rappel). | `courriel.ts`, `journal.ts`, suivi public, rappel |
| `reservation_historique` | Les changements d’une réservation, remplie par le déclencheur `reservations_historique`. Migration pas encore appliquée. | `/api/reservations/historique` |
| `reservation_telephonie`, `reservation_appels` | Branchement Ubefone (empreinte du code) ; appels reçus, quatorze jours. Migration appliquée le 25/12/2026. | `telephone.ts`, `/api/public/appels`, `/api/reservations/appels`, `/telephonie`, tâche de la nuit |
| `reservation_verrous` | Bail court de la réservation en ligne. | `verrou.ts` |
| `reservation_essais` | Empreintes des essais des visiteurs. | `essais.ts` |
| `etablissement_params` | Clé `reservations` : tous les réglages du cahier (dont `ordreZones`, `regrouperServices`, `heuresTables` depuis le 24/12/2026). Clé `reservations_plan` : les plans de salle (salles, tables, décor, groupes, ordre d'attribution, tables bloquées). Clé `reservations_etiquettes` (26/12/2026) : le catalogue des étiquettes (catégories ordonnées, couleur, « réservée », étiquettes). | `acces.ts`, `etiquettes.ts`, `/reglages`, `/plan`, `/jardin`, `/etiquettes` |
| `popina_products` | Touches de la caisse (domaine Cuisine) : la carte actuelle. Lecture seule de `id`, `name`, `category` des touches actives. | `carte.ts` |
| `objectifs` | Places à l'abri et au jardin (`capacite_salle`, `capacite_midi`, `capacite_jardin`) : une seule valeur partagée avec le taux de remplissage. | `acces.ts` (lecture), `/reglages` (écriture si changées à l'écran) |
| `meteo_daily` | Prévisions par jour et service, colonne `maj` (date de prise). | Lecture seule, `lirePrevisions` |
| `etablissements`, `employes`, `profiles` | Nom, slug, jours de fermeture ; prénoms de l'équipe (« pris par », « mis à jour par »). | Lecture seule |
| `clients` | Ancien carnet de l'événementiel. | `/clients`, devis, factures clients, `EventForm` : en direct depuis le navigateur |
| `prendre_verrou_reservation`, `rendre_verrou_reservation` | Fonctions du bail. | Serveur seulement |
| `noter_essais_reservation` | Note et compte les essais. | Serveur seulement |

Migrations : `supabase/migrations/20261223100000_reservations.sql`, `…150000_reservations_etats.sql`, `…180000_reservations_jardin_souhaite.sql`, `20261224120000_reservations_en_ligne.sql`, `…140000_reservations_suivi.sql`, `…160000_meteo_maj.sql`, `…180000_reservation_clients_import.sql`, `20261225100000_reservations_messages.sql`. Toutes sont écrites en ajout pur et rejouables. Appliquée le 24/12/2026 : `20261226100000_reservation_clients_preferences.sql` (colonnes `tables_preferees` et `plats_habituels` de `reservation_clients`), retour arrière dans `supabase/retour-arriere/`. **Écrite, non appliquée** : `20261227100000_reservations_etiquettes_couleur_option.sql` (colonnes `etiquettes`, `couleur` et `option_jusqu_au` de `reservations`), retour arrière prêt, à relire par la discussion Sécurité puis à accorder par Paul.

### Données personnelles stockées

- Dans `reservations` : nom, prénom, civilité, téléphone, e-mail, notes libres.
- Dans `reservation_clients` : nom, prénom, civilité, téléphone, e-mail, note, étiquettes (dont, depuis le 26/12/2026, des allergies et restrictions alimentaires si l'équipe les pose : une donnée sensible, vue par toute l'équipe du cahier depuis la demande de Paul du 24/12/2026), tables préférées et plats habituels, langue, « bloqué », « déjà pas venu », nombre de venues, accords pour les e-mails et les SMS d'information avec leur date.
- Volontairement non repris de Zenchef : date de naissance, allergies, coordonnées professionnelles, société.
- Qui lit : toute personne qui a l'autorisation du cahier, pour son établissement seulement, une fiche à la fois depuis une réservation, et 6 propositions au plus pendant la saisie d'un numéro ou d'un nom. La liste et la recherche dans tout le fichier sont réservées aux managers et à la direction. Aucun export, aucune sélection en masse. Suppression d'une fiche : direction seulement, à la demande du client (branche du 25/12/2026, voir « Données des clients »).
- La recherche du fichier clients (nom, numéro, adresse) part dans le corps de la demande, pas dans l'adresse de la page ni de la route de l'appli ; les filtres figurent en revanche dans l'adresse de la requête que le serveur envoie à Supabase (comme toute lecture par numéro du cahier) ; la fiche ouverte depuis la liste est lue par son identifiant, pas par son numéro. Le public ne lit jamais une fiche. Les comptes rendus et journaux d'erreur sont écrits sans nom ni adresse.
- En ligne, aucune purge automatique des réservations ni des fiches (seuls les essais et les verrous s'effacent). Sur la branche `claude/bold-babbage-hxekuh` (25/12/2026, pas fusionnée) : durée de conservation réglable et effacement de nuit, éteint au départ. Voir « Données des clients ».

## Tâches automatiques

- `/api/cron/reservations-rappel`, tous les jours à 09:00 UTC (`vercel.json`), protégée par `CRON_SECRET`. Pour chaque établissement dont le réglage « rappel » est actif : e-mail aux réservations confirmées du lendemain qui ont une adresse, puis passage à l'état « à reconfirmer ». Un seul rappel par réservation ; pas de rappel pour une réservation prise depuis moins de douze heures, ni pour un service couvert par une fermeture exceptionnelle (le compte rendu le dit) ; s'arrête d'elle-même si le temps manque et reprend sans doublon.
- Dépendance : la tâche météo (`/api/meteo?action=fetch`, 07:00 UTC, autre domaine) alimente la règle « jardin fermé quand la pluie est annoncée ».

## Fichiers clés

- Règles pures (sans base ni écran) : `src/lib/reservations.ts` (états, réglages et leurs valeurs de départ, ouverture, jardin `jardinDu`, alertes), `reservationsDispo.ts` (moteur de disponibilité en ligne), `reservationsHeures.ts` (heures d'ouverture des tables, ordre des zones), `reservationsPlan.ts` (plans, `proposerTables`, `ordreParZone`, plan de départ `PLAN_BELLO_MIO`), `reservationsDeplacement.ts` (où va une réservation glissée, échange, contrôle du serveur), `reservationsSurTable.ts` (nom coupé, table partagée, chaises), `reservationsCahier.ts` (service de départ, onglets, recherche, créneaux, calendrier), `reservationsPublic.ts` (contrôle des demandes, textes des e-mails, lien de suivi), `reservationsEchanges.ts` (message, proposition, fiche client), `reservationsImport.ts` (import Zenchef), `reservationsFichier.ts` (fichier clients : analyse de la recherche, échappement du filtre, pages, habitués, propositions `filtresProposition`, contrôle d'une fiche à créer), `reservationsNiveaux.ts` (niveaux d'habitués), `reservationsReglages.ts` (brouillons des cadres), `reservationsEtiquettes.ts` (catalogue des étiquettes : départ, contrôle, catégorie et couleur, filtrage selon le rôle, renommage), `reservationsPreferences.ts` (tables préférées, plats habituels, recherche dans la carte).
- Composants : `src/components/reservations/Cahier.tsx` (écran principal), `BarreCahier.tsx` (jour et calendrier, service, couverts face aux places), `ListeCahier.tsx` (onglets, recherche, créneaux, lignes), `FicheReservation.tsx` (nouvelle réservation, modification, client de passage), `Reglages.tsx` et `CadreReglage.tsx`, `ReglagesEtiquettes.tsx` (sous-menu « Étiquettes »), `AtelierPlan.tsx`, `OrdreTables.tsx` (listes d'ordre, réglages et atelier), `HeuresTables.tsx`, `PlanSalle.tsx`, `TableDuPlan.tsx` (une table), `useGlisser.ts` (le geste), `Deplacement.tsx` (ce qui suit le lâcher, « Changer de table »), `FicheClientCahier.tsx` (fiche d'un client), `BulleReservation.tsx` (pop-up d'une réservation), `Reperes.tsx` (option, origine, couleur et accords à la prise), `PiluleEtiquette.tsx` (la seule pilule d'étiquette), `SelecteurEtiquettes.tsx`, `PreferencesClient.tsx` (tables préférées et plats habituels), `FichierClients.tsx` (liste et fenêtre « Nouveau client »), `PropositionsClient.tsx` (clients proposés sous le numéro, le nom ou le prénom), `FenetresEchanges.tsx`, `ImportClients.tsx`, `ReserverEnLigne.tsx`, `SuiviReservation.tsx`, `commun.tsx`.
- Communs : `src/components/ui/MenuFlottant.tsx` et `src/lib/menuFlottant.ts` (menu de la pastille d'état), `src/lib/sortieGardee.ts` (question « Quitter sans enregistrer ? »).
- Tests (`src/lib/__tests__`) : `reservations`, `reservationsDispo`, `reservationsEchanges`, `reservationsEtiquettes`, `reservationsPreferences`, `reservationsFichier`, `reservationsImport`, `reservationsJardin`, `reservationsMenu`, `reservationsPublic`, `reservationsReglagesCadres`, `reservationsRemplissage`, `reservationsSuivi`, `reservationsBulle`, `reservationsHeures`, `reservationsReglagesRoute`, `reservationsFermetures`, `reservationsDeplacement`, `reservationsTablesRoute`, `reservationsSurTable`, `reservationsCahier`, `sortieGardee`.

## Étiquettes et préférences du client (26/12/2026)

Demande de Paul : des étiquettes rangées par catégorie et en couleur comme dans Zenchef, de vraies tables préférées que le cahier propose d'abord, et les habitudes du client prises dans la carte. D'abord le socle (règles, routes, réglages), puis les écrans.

**Catalogue des étiquettes.** Rangé dans `etablissement_params`, clé `reservations_etiquettes` : `{ categories: [{ id, nom, couleur, reservee, etiquettes: [noms] }] }`. Aucune colonne nouvelle. Les fiches gardent leurs étiquettes en texte (`reservation_clients.etiquettes`) ; une étiquette est rattachée à sa catégorie par son nom, sans casse ni accents, « œ » valant « oe » (`categorieDe`). Tant que rien n'est enregistré, le serveur rend le catalogue de départ écrit dans le code (`CATALOGUE_DEPART` : Avertissement, Allergies et restrictions alimentaires, VIP ou relation, Clients, État), comme pour le plan de salle.
- Couleur : une teinte parmi huit (`TEINTES` : rouge, ocre, vert, sarcelle, bleu, violet, prune, gris), jamais une couleur libre. En base on range le nom de la teinte, pas un code couleur.
- Bornes : 12 catégories, 120 étiquettes par catégorie, 40 caractères, un nom d'étiquette une seule fois dans tout le catalogue.
- Une étiquette portée par une fiche et absente du catalogue se range dans « Autres » (gris), catégorie qui n'est pas enregistrée.
- Écriture : `PUT /api/reservations/etiquettes` envoie le catalogue entier avec sa `version` (`ecrireParam`, même garde que `ecrireReglages`).
- Retirer une étiquette ou une catégorie du catalogue ne touche à aucune fiche. Renommer propose de suivre sur les fiches (`/etiquettes/renommer`), jamais d'office. Un nom quitté ne se réutilise qu'une fois ce renommage fini ou laissé de côté (`nomReprisTropTot`), sinon deux groupes de clients se mélangent.
- À l'écran : un seul enregistrement à la fois, et un brouillon commencé sur une catégorie changée depuis ailleurs n'est pas envoyé (`base` du brouillon).

**Qui voit quoi.** Une catégorie `reservee` n'est vue et modifiée que par les managers et la direction. Pour un équipier, le serveur ne renvoie JAMAIS une étiquette d'une catégorie réservée, ni une étiquette hors catalogue (« Autres » : on ne sait pas ce qu'elle dit, ce peut être une allergie ou un avertissement repris de l'ancien outil) : ni dans la fiche (`lireFicheClient`, seule lecture d'une fiche, filtre toujours), ni dans la lecture par numéro du cahier (`GET /api/reservations?telephone=` ou `?client=`), ni dans la liste « déjà utilisées », ni dans le catalogue. La liste du fichier clients reste réservée aux managers et à la direction. Si le catalogue ne peut pas être lu, la fiche n'est pas rendue (plutôt rien que trop).
- Un équipier peut maintenant poser et retirer les étiquettes des catégories ouvertes (avant : aucune). Quand il enregistre, ce qu'il ne voit pas reste sur la fiche, à sa place (`etiquettesEquipier`) ; une étiquette réservée ou libre envoyée par lui est refusée (403).
- Une fiche qui porte des étiquettes cachées à l'équipier le dit, sans nom, catégorie ni nombre (`etiquettes_masquees`) : « D'autres informations sont réservées : demandez à un manager. » « Aucune étiquette. » ne s'affiche que si c'est vrai (une allergie écrite autrement que dans le catalogue tombe dans « Autres » et reste cachée à l'équipier).
- L'écran envoie aussi la liste reçue à l'ouverture (`etiquettes_depart`) : si elle a changé entre-temps, ou si la fiche change pendant l'écriture, le PATCH répond 409 et n'écrit rien.
- Un manager ou la direction garde l'étiquette libre, hors catalogue (`validerFicheClient` l'accepte toujours).
- « Avertissement » est la seule catégorie réservée au départ. « Allergies et restrictions alimentaires » ne l'est plus depuis le 24/12/2026 (Paul : « je veux que toute l'équipe voit les allergènes ») : un équipier les voit, les pose et les retire. Paul peut changer chaque case.

**Tables préférées.** `reservation_clients.tables_preferees` : noms de tables du plan, dans l'ordre de préférence, 6 au plus. À l'écriture, chaque nom est vérifié contre le plan de l'établissement. `proposerTables` reçoit `preferees` : la première table préférée qui est libre pendant le temps de table, non bloquée, ouverte à cette heure, assez grande (ses places couvrent le groupe) et dans une zone où l'on cherche est proposée avant tout le reste, avec `preferee: true` ; le cahier écrit alors « table préférée du client ». Aucune ne convient : règle habituelle. La réservation en ligne ne passe jamais cette option : rien n'y identifie le client de façon sûre, un numéro tapé suffirait à prendre la table d'un habitué. Le cahier propose, il ne place pas tout seul : l'employé appuie sur la table proposée.

**Plats habituels.** `reservation_clients.plats_habituels` : liste de `{ id, nom, type, note? }`, 12 au plus. La carte est celle de la caisse : touches actives de `popina_products` (voir « Décisions »). L'écran n'envoie que `{ id, note? }` ; le nom et le type sont pris côté serveur dans la carte au moment du choix (`composerPlats`) et gardés sur la fiche. À la lecture, chaque plat est marqué `plusALaCarte` s'il n'est plus dans les touches actives (par l'identifiant, puis par le nom). Aucun prix ni coût ne sort de ces routes.

**Migration appliquée le 24/12/2026. Sur une base qui ne l'a pas** : la fiche se lit sans ces deux colonnes (`preferences: false`, listes vides), tout le reste marche, et un PATCH qui porte `tables_preferees` ou `plats_habituels` répond 409 avec un message clair, sans rien écrire. À l'écran, les deux cadres disent « Bientôt disponible ».

**La fiche à l'écran** (`FicheClientCahier`, la même depuis une réservation et depuis `/reservations/clients`). Plein écran sur téléphone, grande fenêtre ailleurs. En tête : nom, numéro, « Appeler ». Compteurs : Venues (dont avant le cahier), Annulations et Pas venu (cahier seulement) ; « Déjà pas venu (ancien outil) » est une pastille, car l'import ne donne pas de nombre. Deux onglets, Détails et Réservations.
- Un seul modèle de saisie : chaque cadre se lit, « Modifier » l'ouvre, et il a son propre « Enregistrer » qui n'envoie que ses champs. Fermer avec un changement en cours pose la question. Une saisie se compare à la fiche telle qu'elle était à l'ouverture du cadre, jamais à la fiche relue : sinon un champ non touché repart avec son ancienne valeur (un accord e-mail tombé redevenait « Oui »).
- Étiquettes : une fenêtre à part (`SelecteurEtiquettes`), avec recherche et pilules par catégorie. Un équipier n'y voit ni catégorie réservée, ni « Autres », ni création.
- Tables préférées : choisies par salle, dans l'ordre où on les touche, puis Monter, Descendre, Retirer. Une table qui n'est plus au plan est signalée et retirée à l'enregistrement.
- « Nouvelle réservation » : depuis le cahier, ouvre la prise de réservation préremplie (type `Modele` de `FicheReservation.tsx`, le même que « Dupliquer ») ; depuis le fichier clients, mène à `/reservations?client=<identifiant>`, que le cahier lit puis efface de l'adresse. Jamais de numéro ni de nom dans cette adresse.
- Dans la réservation : étiquettes en couleur, « Ses plats habituels » repliable, et « Ses tables préférées » à toucher au-dessus du choix de table (la zone suit la table).

## Proposer un client pendant la saisie (24/12/2026)

Demande de Paul : en tapant un numéro, un nom ou un prénom, voir le client proposé, avec son nom complet, son numéro, son e-mail, et surtout s'il est VIP ou habitué.

- Dans la fiche de réservation (`PropositionsClient.tsx`), sous le champ en cours : prénom et nom, « Bloqué », niveau d'habitué, étiquettes des catégories VIP et Allergies, numéro, e-mail, nombre de venues. En modification, rien n'est cherché tant que le champ n'est pas retouché.
- Règle (`filtresProposition`) : 3 lettres ou 4 chiffres au moins ; chaque mot tapé doit commencer un mot du nom ou du prénom, sans casse ni accents ; l'e-mail n'est pas cherché. Un nom de deux lettres ne se propose donc pas par le nom seul (par le numéro ou avec le prénom, oui). Les plus venus d'abord, cahier et avant le cahier ensemble (`plusVenus`), parmi 60 fiches lues au plus (`RESERVE_PROPOSITIONS`, les plus venues avant le cahier) : au-delà de 60 homonymes, un client connu du seul cahier peut manquer ; le prénom avec le nom, ou le numéro, le retrouve.
- Le nom et le prénom se cherchent ensemble s'ils ont été tapés tous les deux ; un champ rempli par une fiche ne resserre pas la recherche (`texteProposition`). Toucher une proposition remplit numéro, nom, prénom, civilité et e-mail, puis ramène la fiche par le même chemin qu'un numéro reconnu. Tant qu'on ne choisit pas, rien de ce qui est tapé n'est remplacé. Si la recherche ne répond pas, rien ne s'affiche et la saisie continue.
- L'adresse reprise de la fiche n'envoie rien toute seule : la ligne « E-mail de confirmation » demande, et la réponse de départ est Non, y compris en modification.
- Numéro corrigé après un mauvais choix : l'adresse du client précédent s'en va (en modification, celle de la réservation revient), et un « Oui » donné pour elle ne vaut plus (`adresseApresNumero`). Un client choisi sans e-mail n'efface pas l'adresse d'une réservation qui n'avait pas de numéro (`adresseDuChoix`).
- La fiche du client choisi se relit par son identifiant (`GET /api/reservations?client=`). Un numéro tapé, ou celui d'une réservation qu'on ouvre, passe encore dans l'adresse de la route (`?telephone=`).
- Les catégories VIP et Allergies ne se suppriment pas (écran et PUT, `categorieFixe`) : les propositions les reconnaissent à leur identifiant, gardé quand on les renomme.
- Flèches, Entrée, Échap (qui ferme la liste et pas la fenêtre). La page défile juste assez pour montrer la liste ; à la souris, la liste ne se ferme qu'une fois le clic fini, sinon le bouton visé bougerait.
- La route ne sert pas à parcourir le fichier : 6 fiches, pas de page, pas de total, ni nom ni numéro dans les journaux. Il n'y a pas de limite au nombre de demandes.
- Le bandeau du client reconnu (`ResumeClient`, allégé le 24/12/2026 : « ça fait trop gros ») : ni titre ni accord pour les e-mails. Nom, étiquettes à la suite (VIP, niveau, allergies, puis les autres), numéro et e-mail, puis « 3 venues · dernière le 24 décembre » et les absences. L'accord se lit sur la fiche client et dans les cases de la prise.

## E-mails à la charte et gestes du doigt (25/12/2026)

Demande de Paul, mise en ligne acceptée le 25/12/2026.

- **E-mails** (`composer`, `reservationsPublic.ts`) : fond crème, cadre blanc, nom du restaurant en terracotta, réservation dans un cadre, gros boutons. En tableaux, sans image. Le texte brut reste envoyé avec.
- **Boutons** : confirmation « Voir ma réservation » et « Annuler ma réservation » ; rappel de la veille « Je confirme ma venue » et « J'annule ma réservation ». Ils mènent à `/reserver/suivi` avec `&geste=confirmer` ou `&geste=annuler`. **Ouvrir le lien ne change rien** : des messageries ouvrent les liens toutes seules. Le client approuve d'un appui sur la page.
- **Adresse des liens** (`origineSuivi`) : `NEXT_PUBLIC_SITE_URL`, sinon `VERCEL_PROJECT_PRODUCTION_URL`, donnée par l'hébergeur.
- **Boutons rapides** (`RaccourcisLigne.tsx`) : glisser une ligne vers la gauche découvre trois états au plus (réglage `raccourcis`, au départ Assis, Terminé, Annulé). Seuls ceux de `etatsProposes` s'affichent. Glisser ne change rien, c'est l'appui qui agit.
- **Balayage** (`useBalayage.ts`) : salle suivante sur le plan, mois et semaine dans le calendrier. Une salle plus large que l'écran défile d'abord ; le balayage compte une fois au bout. L'appui long reste le glisser d'une réservation.
- **Calendrier partagé** (`CalendrierMois.tsx`) : le cahier et « Autres » dans la prise de réservation, à la place du champ date du navigateur.

## Alerte après un no-show (25/12/2026)

Demande de Paul : garder le no-show sur le client jusqu'à ce qu'il revienne, avec une alerte à sa prochaine réservation. Mise en ligne acceptée le 25/12/2026.

- `src/lib/reservationsAbsence.ts` : le dernier no-show du cahier, tant qu'aucune venue ne le suit. Calculé à chaque lecture, **rien n'est écrit sur la fiche** : corriger l'erreur ou asseoir le client suffit à l'effacer. Réserver à nouveau n'est pas revenir.
- Pastille « No-show le 12/12 » (`TagAbsence`), seulement sur une réservation d'après, ni annulée ni manquée elle-même (`absenceAvant`) : liste, pop-up, fiche client, propositions. Phrase d'alerte dans le bandeau du client pendant la prise.
- Les absences de l'ancien outil n'ont pas de date : elles gardent « Déjà pas venu », sans cette alerte.

## Après la visite : no-show et avis Google (25/12/2026)

Demande de Paul. Mise en ligne acceptée le 25/12/2026, **envois éteints** ; **migration `20261228100000_reservations_suites_visite.sql` préparée, pas appliquée** (sauvegarde, relecture Sécurité et accord de Paul d'abord).

- Deux e-mails, **éteints au départ** (Réglages, « Réservation en ligne », cadre « Après la visite » ; `suites` dans les réglages, `reservationsSuites.ts`). Textes : `reservationsSuitesCourriels.ts`.
- **Après un no-show** : un mot bienveillant, le lendemain, seulement si l'état n'a pas été corrigé et si le client n'est pas revenu.
- **Avis Google** : après la prochaine visite de chaque client, habitués importés compris, puis une seconde et dernière fois cinq visites plus tard. Google n'accepte pas d'avis écrit dans un e-mail : les étoiles ouvrent la fiche. Demande identique pour tous, sans trier les clients contents (règle de Google).
- **Refus** : un client bloqué, ou l'étiquette « Pas d'e-mail après visite » sur sa fiche (`refuseSuites`). Passé, demandes et refus se cherchent par fiche, par adresse et par numéro.
- Envoi par la tâche du rappel (`cron/reservations-rappel/suites.ts`), une seule fois par réservation grâce au journal. Sans la migration, l'activation est refusée et rien ne part.

## Qui appelle (25/12/2026)

Demande de Paul, sur le modèle du « popcall » de Zenchef. Migration `20261228120000_reservation_appels.sql`. **Appliquée dans la vraie base le 25/12/2026 et branche fusionnée dans `main` le même jour, sur demande expresse de Paul, sans sauvegarde préalable ni relecture de la Sécurité (« pour cette fois ») : sauvegarde à faire par Paul à son retour, relecture Sécurité à faire après coup.** Contrôlé après coup : accès activés sans aucune règle, aucun droit pour les visiteurs ni les comptes connectés, fonction réservée au serveur, rien d'existant modifié. Reste à faire : essai sur l'iPad, puis un vrai appel Ubefone avant de coller l'adresse chez eux.

- **Le trajet** : Ubefone appelle `POST /api/public/appels?cle=…` à chaque étape (sonne, décroché, en attente, fini) ; la fonction SQL `noter_appel_reservation` range l'étape ; un signal vide part sur un canal Supabase Realtime au nom imprévisible ; les écrans relisent `GET /api/reservations/appels`, qui contrôle qui demande. Sans signal, ils relisent toutes les 4 s (15 s quand la liaison est établie).
- **Le bandeau** (`BandeauAppel`, posé dans `AppShell`) : en haut de toutes les pages, pour qui a le cahier et dont l'écran est ouvert. Nom, statut, fréquence, VIP et allergies, dernière venue, prochaine réservation. « Nouvelle réservation », « Sa réservation », « Voir la fiche » ouvrent `/reservations?appel=<identifiant>` : ni nom ni numéro dans l'adresse. Une fenêtre déjà ouverte n'est jamais remplacée. Il reste une minute après la fin.
- **Le code secret** : créé par la direction dans Réglages, « Téléphone », « Qui appelle » ; montré une seule fois, la base n'en garde que l'empreinte. Ubefone ne signe pas ses envois : ce code est la seule protection. Le refaire coupe l'ancien.
- **Pourquoi deux tables** : `etablissement_params` se lit depuis le navigateur par toute l'équipe ; les numéros et l'empreinte n'y ont pas leur place. `reservation_appels` s'efface au bout de quatorze jours (à chaque nouvel appel et par la tâche quotidienne).
- **Règles** (`src/lib/reservationsAppels.ts`) : appels passés par l'équipe et appels entre postes laissés de côté ; « décroché » ne compte que si c'est un poste (`called_object_type` = `user`), pas le menu vocal ni le répondeur ; plusieurs postes qui sonnent font un seul appel ; un numéro masqué est dans la liste, sans bandeau.
- **Essai** : le bouton « Essayer » du réglage montre un faux appel sur les écrans, sans Ubefone.
- **Toute l'entreprise Ubefone passe par la même adresse**, et la ligne appelée n'est pas contrôlée : le compte ne sert qu'à Bello Mio (Paul, 25/12/2026). Si une autre ligne y est ajoutée un jour, l'écarter dans `lireEvenement` d'après `original_called_number`.
- **La liste des quatorze jours est visible de toute personne qui a le cahier** : rappeler est le travail de l'équipe. Décision de Paul du 25/12/2026 : toute l'équipe. À relire par la discussion Sécurité.
- **La fin d’un appel** (relecture du 25/12/2026, `docs/relectures/2026-12-25-appels-ubefone.md`) : un « fini » sans heure de décroché termine la conversation, sauf dans les dix secondes qui suivent le décroché, où c’est un autre poste qui cesse de sonner. Dans ce cas, sans autre nouvelle, l’écran la tient pour finie au bout de cinq minutes, pas d’une heure.
- **Application fermée : une notification** (25/12/2026, décision de Paul relue par la Sécurité ; **à relire par la Sécurité avant mise en ligne**, aucune migration). Le bandeau reste affiché partout, tablette comprise. En plus, un appareil peut être prévenu quand l'application est fermée : cadre « Prévenir cet appareil » en haut de `/reservations/appels`, appareil par appareil, éteint au départ, **activé par un manager ou la direction seulement** (décision de Paul du 25/12/2026 ; un équipier ne voit pas le cadre, et la route le refuse). Sur la tablette partagée, le compte connecté est celui de la tablette : le responsable tape son code à quatre chiffres, et la route reconnaît par le jeton de la tablette une fiche employé liée à un compte de manager ou de direction actif, de cet établissement. L'appareil est alors inscrit sous le compte de la tablette (`AlerteAppareil`, `POST /api/reservations/appels/appareil`). La notification s'affiche sur l'écran verrouillé : elle porte **le nom, le numéro, le statut et la fréquence, rien d'autre** : ni allergie, ni « client bloqué », ni « déjà pas venu », ni nombre de venues (statut et fréquence ajoutés à la demande de Paul le 25/12/2026, après la relecture de la Sécurité qui disait « nom et numéro » : à lui redire) (`texteAlerte` dans `src/lib/reservationsAppelsAlerte.ts`). Elle part au premier poste qui sonne, une fois par appel ; jamais pour un numéro masqué. À chaque appel le compte est recontrôlé (actif, de cet établissement, autorisation du cahier) dans `alerteAppel.ts`. La liste des appareils est la clé `reservations_appels_appareils` de `etablissement_params` : le compte et l'empreinte de l'adresse d'envoi, 30 au plus. Rien n'est écrit dans la cloche de l'appli (la table `notifications` garderait le nom). Le bouton « Essayer » des réglages envoie aussi la notification, marquée « Essai ».
  - **Pourquoi appareil par appareil** : les abonnements existants servent au planning, souvent sur des téléphones personnels. Envoyer d'office à tous les comptes qui ont le cahier aurait montré les clients du restaurant sur ces téléphones, hors service.
  - **Limites** : sur iPad, l'application doit être sur l'écran d'accueil et les notifications acceptées ; la notification arrive avec quelques secondes de retard et ne disparaît pas à la fin de l'appel ; il faut les clés `NEXT_PUBLIC_VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY` dans Vercel. **Jamais essayée sur un vrai iPad** : seuls les règles, la route et l'écran sont vérifiés.
- **Ordre de mise en ligne** : relecture Sécurité et accord de Paul, sauvegarde, migration, puis seulement la fusion.
- **Copies d’essai** : elles écrivent dans la vraie base. Dès que de vrais appels arrivent, l’adresse, l’essai et le débranchement y sont refusés.
- **Risques à accepter par Paul et la discussion Sécurité** : le code secret voyage dans l’adresse et peut rester dans les journaux de l’hébergeur (refaire l’adresse au départ de qui y avait accès) ; le canal de réveil est public mais vide, et change de nom chaque nuit ; les sauvegardes gardent les numéros au-delà de quatorze jours ; les personnes qui appellent ne sont pas encore informées ; sur une tablette partagée, le bandeau suit le droit du compte tablette.
- **À confirmer avec un vrai appel** : le comportement du menu vocal et des groupes de postes, l'identifiant d'un appel transféré, et si les webhooks sont compris dans l'abonnement. Zenchef passe par deux comptes SIP « PopCall » chez Ubefone : ne pas y toucher.

## Données des clients : information, durée, effacement (25/12/2026)

Demande de Paul avant l'ouverture au public. **Fusionné dans `main` le 25/12/2026 sur demande de Paul, avant la relecture de la Sécurité, qui reste à faire. Aucune migration** : tout tient dans la clé `reservations` de `etablissement_params` (cadre `donnees`) et dans les tables existantes.

- **Le réglage** : Réglages, « Fichier clients », cadre « Données des clients », direction seulement. Société responsable, adresse où les clients écrivent, durée en années (1 à 10, 3 au départ), effacement automatique (éteint au départ). Le cadre compte ce qui serait effacé avant qu'on l'allume (`GET /api/reservations/conservation`).
- **L'information** (`texteInformation` dans `src/lib/reservationsDonnees.ts`, bloc `InformationDonnees`) : une phrase sous le bouton de la page `/reserver` et un bloc à déplier, repris sur la page de suivi. Qui garde les données, lesquelles et pourquoi, qui les voit, combien de temps, les droits et la CNIL ; un paragraphe « Quand vous nous appelez » (numéro gardé quatorze jours) dès que le téléphone est branché. **Texte à faire relire par Paul, et par son conseil s'il en a un.**
- **Verrou** : la réservation en ligne ne peut pas être ouverte tant que la société et l'adresse ne sont pas enregistrées (409), et ces deux champs ne peuvent plus être vidés tant qu'elle est ouverte. Les autres cadres ne sont jamais bloqués.
- **Passé la durée** (`conservation.ts`, appelé à la fin de la tâche `reservations-rappel`, seulement si l'interrupteur est allumé) : une réservation plus ancienne que la durée perd nom, prénom, civilité, numéro, adresse, note, étiquettes et lien de suivi, et le texte de ses messages au journal ; la ligne reste pour les statistiques, sous le nom « Effacé ». Une fiche client sans réservation, création, modification ni import depuis la durée est supprimée. 500 réservations et 500 fiches au plus par nuit ; les fiches ne partent que lorsqu'il ne reste plus de vieille réservation à traiter. Jamais moins de douze mois, quel que soit le réglage.
- **À la demande d'un client** : cadre « Effacer ce client » en bas de sa fiche, direction seulement, avec question de confirmation (`DELETE /api/reservations/clients?id=`). Refusé s'il a une réservation aujourd'hui ou à venir. Efface la fiche, ses appels notés, et l'identité de toutes ses réservations (celles de sa fiche et celles prises avec son numéro). Ne se défait que par une sauvegarde.
- **Les numéros des appels** (point 3 de la relecture Ubefone) : finalité, reconnaître qui appelle et rappeler les appels manqués ; quatorze jours dans la base, puis effacés ; vus par toute personne qui a le cahier (décision de Paul du 25/12/2026 : toute l'équipe, pas seulement les responsables). Les appelants sont informés par le paragraphe « Quand vous nous appelez » de la page de réservation ; rien ne les prévient au téléphone (une annonce vocale se réglerait chez Ubefone, hors de l'appli).
- **Sauvegardes** : elles sont faites sur le Mac de Paul, hors dépôt, et gardent ce qui a été effacé (fiches, réservations nominatives, numéros des appels) tant qu'elles sont gardées. **Décidé par Paul le 25/12/2026 : 7 jours de garde** ; le texte d'information dit donc « quelques jours de retard ». À faire, hors dépôt : le script de sauvegarde n'efface encore rien, et la Sécurité signale le même jour que l'existence même des sauvegardes est à vérifier (`docs/relectures/2026-12-25-securite-stock-et-reservations.md`, branche `claude/affectionate-fermi-1lsc0x`). Après la restauration d'une sauvegarde, relancer l'effacement et refaire à la main les effacements demandés depuis.
- **Registre** : le dépôt ne tient pas de registre des traitements. À ajouter à celui de l'entreprise : fichier des réservations et des clients (finalité : tenir le cahier et reconnaître les clients ; base : demande du client et intérêt du restaurant ; durée réglée ; destinataires : équipe, hébergeurs de l'appli et des e-mails) et numéros des appelants (quatorze jours).
- **Pièges** : ne jamais chercher un client par le nom « Effacé » ; une réservation effacée n'a plus de `client_id` utile ni de lien de suivi. L'effacement écrit `updated_by` vide. Tant que l'interrupteur est éteint, la durée annoncée aux clients n'est pas appliquée : le cadre le dit.
- **Tests** : `reservationsDonnees.test.ts` (règles), `reservationsReglagesRoute.test.ts` (verrou, direction), et deux tests sur une base jetable, sautés sans elle : `reservationsAppelsBase.test.ts` (variable `BASE_ESSAI_APPELS` : adresse d'une base PostgreSQL locale où la migration des appels est passée) et `reservationsConservationBase.test.ts` (`REST_ESSAI_CAHIER` et `REST_ESSAI_SECRET` : un PostgREST local sur une base où les migrations du cahier sont passées). **Jamais sur la vraie base : ces tests écrivent et effacent.**
- **Vérifié le 25/12/2026** sur base locale et dans un navigateur (téléphone, tablette portrait et paysage, ordinateur) : page publique, page de suivi, cadre de réglage, effacement d'une fiche (accepté, puis refusé pour un client avec réservation à venir). **Pas vérifié** : la vraie base, la tâche de nuit en conditions réelles, l'e-mail.

## Page d’une réservation, historique et gestes (25/12/2026)

Demande de Paul d’après une vidéo de l’application Zenchef. **Écrit, pas encore en ligne ; migration `20261228140000_reservations_historique.sql` préparée, pas appliquée** (retour arrière prêt).

- **La page** (`PageReservation.tsx`) : date, heure, couverts et table en haut, puis quatre onglets, Réservation, Contexte, Client, Historique. Sur téléphone, toucher une réservation l’ouvre à la place du pop-up ; sur iPad et ordinateur, le pop-up reste et elle s’ouvre par « Détails et historique ».
- **Contexte** (`src/lib/reservationsContexte.ts`) : les couverts qui arrivent à chaque créneau du service. Annulées et no-shows ne comptent pas.
- **Historique** : la table `reservation_historique` est remplie par un déclencheur de la base, quel que soit l’écran d’où vient le changement. Le déclencheur ne bloque jamais un enregistrement. Il garde les valeurs de l’état, du jour, de l’heure, des couverts, des tables, des zones, de la couleur et de l’option ; pour le nom, le téléphone, l’e-mail, la note et les étiquettes, il note seulement « modifié », sans le contenu.
- **« Annuler ce changement »** : le dernier geste de l’équipe seulement, sur l’état ou la table, et si rien n’a bougé depuis (`reprisePossible`). Il passe par les mêmes routes que la liste : une table reprise entre-temps est refusée.
- **`updated_by`** dit qui a fait le changement. Les écritures sans membre de l’équipe (lien du client, rappel de la veille) le mettent à `null` : ne pas l’oublier dans une nouvelle route, sinon le geste est attribué à la dernière personne passée.
- **Texte des messages** : `reservation_journal.contenu`, rempli pour « Envoyer un message ». Sans la migration, le message part et son texte n’est pas gardé.
- **Gestes** (`RaccourcisLigne.tsx`) : vers la gauche les trois états choisis dans les réglages, vers la droite Dupliquer, Message et Plus.
- **Numéro de table touché** : le plan passe en « choisir une table » (`choix` de `PlanSalle`), bord vert pour les tables libres et assez grandes. Le choix finit dès que la table de la réservation change, ici ou sur un autre poste.
- **Téléphone** : la recherche et « Nouvelle réservation » flottent en bas de l’écran.
- **Dessin d’une étiquette** (`IconesEtiquettes.tsx`) : trouvé d’après son nom, rien n’est enregistré.
- **Touches d’état** (`TuileEtat`) : fond teinté, contour, picto et texte de la même couleur en plus foncé (demande de Paul du 25/12/2026).

## Réservation terminée : verrouillée (26/12/2026)

Demande de Paul : une réservation passée à « Terminé » reste en mémoire mais ne se touche plus, une fois passé le délai
du bouton « Annuler » (huit secondes).

- `verrouillee(r)` dans `src/lib/reservations.ts` : vrai pour l'état « terminée ». `etatsProposes` ne rend alors plus rien :
  plus de boutons d'état en glissant vers la gauche, plus de tuiles d'état dans le menu ni sur la page.
- « Modifier la réservation » est grisé avec la raison ; les tuiles date, heure, couverts de la page ne s'ouvrent plus ;
  les étiquettes de la réservation ne se changent plus ; l'historique ne propose plus de revenir en arrière.
- La table ne se déplaçait déjà plus (`deplacable`).
- Restent possibles : dupliquer, écrire au client, voir sa fiche, l'historique, l'appeler (les gestes de gauche et « Plus »).
- **C'est un verrou d'écran** : la route `/api/reservations` ne refuse rien. Le « Annuler » des huit secondes passe par elle.
- Les autres états d'un jour passé (confirmée restée telle quelle, no-show, annulée) ne sont pas verrouillés : il faut
  pouvoir les corriger après coup.
- **Les responsables peuvent rouvrir** (décision de Paul du 26/12/2026) : ligne « Rouvrir la réservation » dans le menu
  et le pop-up, pour un manager ou la direction (`donnees.modifiable`). La réservation retrouve alors ses états et sa
  fiche sur cet écran, jusqu'au rechargement de la page ; rien n'est écrit en base tant qu'on ne change rien.
  Un équipier ne voit pas cette ligne.

## Statistiques (25/12/2026)

Page `/reservations/statistiques` (picto en haut du cahier ; au téléphone, lien au bas de la liste), route GET `/api/reservations/statistiques?du&au`, managers et direction. Règles pures : `reservationsStatistiques.ts`.

- La route ne rend que des nombres : aucun nom, numéro ni identifiant de client. Elle ne fait que lire. Une lecture en échec est dite, jamais un total partiel. À faire relire par la discussion Sécurité (nouvelle route).
- La journée en cours n'est jamais comptée. Un an au plus. Comparaison avec la période d'avant de même longueur, seulement si le cahier était déjà tenu à son premier jour.
- Un couvert compte comme dans le cahier (`compte`). Une réservation passée restée « attendue » est comptée comme venue, et un message le dit.
- **Remplissage** : couverts à l'abri face aux places à l'abri des zones ouvertes (même règle que le cahier, `placesOuvertes`), par service ouvert depuis la première réservation du cahier. Le jardin est à part : la météo passée n'est pas gardée. **Piège** : ce sont les places et les horaires réglés aujourd'hui, même pour les mois passés.
- **No-show** : parmi les réservations venues ou pas venues, sans les annulées. **Annulations** : parmi toutes celles qui ont été prises. La liste d'attente est hors de tout.
- **Nouveau client** : aucune visite avant la période, ni dans le cahier ni dans l'ancien outil. Compté une fois. Une réservation sans fiche est dite à part.

**Vos clients** (25/12/2026, demande de Paul, en ligne), sous les statistiques : 30 meilleurs clients par nombre de visites (une ligne ouvre la fiche, les bloqués n'y sont pas), clients par statut et par fréquence, étiquettes posées par l'équipe. Tout le fichier, sans la période : les visites reprises de l'ancien outil n'ont pas de date. Route GET `/api/reservations/statistiques/clients` (managers et direction ; noms et numéros des 30 premiers, comme le fichier clients), règles pures `reservationsStatsClients.ts`. Accès à faire relire par la discussion Sécurité.

## Les deux tags automatiques d'un client (25/12/2026)

Demande de Paul, d'après son document sur les tags de Zenchef. Deux calculs à l'affichage, jamais écrits sur la fiche. Dessins : `TagsClient.tsx`.

**1. Le statut, selon le nombre de visites** (`reservationsNiveaux.ts`)
- Un visage dans un rond teinté : Client normal (0, gris), Bon client (1 à 2, jaune), Très bon client (3 à 8, orange), Excellent client (9 et plus, rouge, des étoiles dans les yeux). Le visage suit le rang du statut, pas son nom.
- Réglage `habitues` de la clé `reservations` (cadre « Statut des clients », managers et direction, garde de version) : une liste `{ nom, des, couleur }`, 8 au plus, noms et nombres tous différents. Jaune et orange n'existent que pour ces visages (`TEINTES_NIVEAU`) : `TEINTES` sert aussi à la couleur d'une réservation, contrôlée en base.
- Les anciens noms de départ (Déjà venu, Régulier, Habitué), enregistrés tels quels en production, s'affichent comme les nouveaux (`niveauxActuels`, à l'écran et jamais sur le serveur : une page restée ouverte sur la version d'avant planterait en recevant du jaune ou de l'orange). La base ne change que si l'on enregistre ce cadre-là. Une liste vidée exprès reste vide.

**2. La fréquence, selon les dates de visite** (`reservationsFrequence.ts`)
- Nouveau, Récent, Régulier, Très régulier, Habitué, À reconquérir, Perdu. Un trimestre est une tranche de trois mois comptée à rebours depuis aujourd'hui (jour de Paris). La venue du jour ne compte pas encore. Les règles ne se règlent pas ; elles sont rappelées sous le statut dans les réglages.
- **Piège : les visites importées n'ont pas de date.** Pour ces clients, le tag n'apparaît que si toutes les répartitions possibles donnent le même (ou au moins « Très régulier »). Il manque donc souvent au début, et c'est voulu.
- Un client revenu une seule fois après plus d'un an n'entre dans aucune règle du document : pas de tag.
- Le nombre importé compte les réservations de l'ancien outil, peut-être aussi des annulées : dans un an, « Perdu » pourrait donc désigner quelqu'un jamais venu.
- Dans la liste du jour serrée (téléphone, iPad), les deux dessins seuls ; le nom se lit en touchant la réservation.

- `niveauClient(niveaux, venues)` donne le plus haut niveau atteint. Venues = venues du cahier plus venues d'avant le cahier. C'est un calcul à l'affichage, jamais une étiquette écrite sur la fiche.
- Affiché dans la proposition, le bandeau du client reconnu, le pop-up d'une réservation, la fiche client, le fichier clients et la liste du jour. Pour la liste du jour, une seule lecture de plus (`lireClientsPeriode`, 1 000 clients au plus), qui rend aussi les VIP, le nom et le prénom des fiches et les venues d'avant la semaine ; si elle échoue, la liste s'affiche sans niveau, sans VIP, sans prénom repris et sans nouveaux clients.
- Le filtre « Les plus fidèles » du fichier clients (« Habitués » avant le 25/12/2026) suit le plus haut niveau, ou 5 venues si la liste est vidée (`seuilHabitues`).

## Prise enrichie et liste du jour (27/12/2026)

Remplacement de Zenchef, points 3 et 4 de l'ordre validé par Paul. Règles pures dans `src/lib/reservationsPrise.ts`.

**Migration `reservations_etiquettes_couleur_option` appliquée en production le 25/12/2026** (sauvegarde faite par Paul, son accord pour ces quatre colonnes : `etiquettes`, `couleur`, `option_jusqu_au`, `zone_souhaitee` ; 11 réservations avant et après, inchangées). Premier enregistrement réel de ces champs à confirmer. **Sur une base qui ne l'a pas**, le cahier marche comme avant : `avecProposition` relit sans ces colonnes, le GET rend `enrichie: false`, la fiche dit « bientôt disponible », et un envoi qui contient l'un de ces champs reçoit 409 avant toute écriture.

- **Étiquettes de réservation** : 10 au plus, colonne `reservations.etiquettes`. Seconde famille du catalogue (clé `reservations` à côté de `categories`), départ « Type d'événement » (`DEPART_RESERVATIONS`). Un catalogue enregistré sans elle reçoit celle de départ ; une famille vidée exprès reste vide. Un même nom peut exister dans les deux familles. Le rôle s'applique comme pour les clients : tout passe par `pourCahier`, qui filtre et pose `etiquettes_masquees`.
- **Couleur** : une teinte de la palette ou rien. Fond de la ligne légèrement teinté, la pastille restant à la couleur de l'état ; un point sur la table du plan.
- **Sous option** : `option_jusqu_au`. La réservation garde son état et prend sa place. Pastille dans la liste et sous le plan, rouge quand la limite est passée ; rien ne s'annule seul. « Lever l'option » la confirme et demande à part si un e-mail doit partir (`avec_courriel: true`), jamais d'office. Sous option : ni confirmation, ni rappel de la veille, et la page de suivi du client dit « en attente de confirmation ». Mettre sous option retire du journal une confirmation déjà partie, pour que la levée puisse l'envoyer de nouveau. L'option d'une réservation annulée reste en base et se voit dans la fiche dès qu'on la rétablit.
- **Zone demandée** : `zone_souhaitee`, à part de `zone` (où la réservation est placée). À la prise, la zone choisie la note et « Pas de préférence » la laisse vide ; ensuite elle ne change que par « Demandée par le client » dans la fiche, jamais en déplaçant la réservation. Au jardin, `jardin_souhaite` vaut demande. Dans la liste, `InfosResa` (`Reperes.tsx`) met un fond à la couleur de la zone si le client l'a demandée, aucun fond sinon, et écrit « Voulait … » quand il est placé ailleurs. Les réservations d'avant la migration restent sans préférence, modifiables dans la fiche.
- Une copie (« Dupliquer ») ne reprend ni étiquettes, ni couleur, ni option.

**Sans la migration, dès la mise en ligne :**

- **Accords à la prise** (cadre « Qui ») : une ligne repliée au départ (« Accords du client · e-mails, SMS ») ; ouverte, les e-mails et SMS d'information, avec la phrase à dire. Rien n'est coché d'avance ; un accord déjà donné se lit avec sa date et ne se retire que par son bouton. Écrits sur la fiche client (`noterAccords`, mêmes règles qu'`ecritureFicheClient`), seulement si l'équipe a touché la case. Si l'écriture échoue, la réservation est gardée et l'écran le dit. `adresseRemplacee` dit, avant l'enregistrement, quand l'adresse de la fiche sera remplacée et l'accord perdu : à garder d'accord avec `rattacherClient`.
- **Compteurs** (`COMPTEUR_DE`) : à venir = confirmé, à reconfirmer, reconfirmé ; en salle = arrivé, assis, addition ; terminées ; en attente. Annulées, no-show et liste d'attente sont hors du total, et dites à part. Depuis le 24/12/2026 ce sont les onglets de la liste, voir « Mise en page du cahier ».
- **Origine** en picto sur chaque ligne (téléphone, arobase, boutique ; le nom se lit au survol et par un lecteur d'écran), en pastille dans le pop-up ; **nouveaux clients** par créneau : aucune venue avant, cahier et ancien outil. Une réservation sans numéro ne se compte pas ; lecture en échec : rien n'est affiché.

## Pop-up d'une réservation (24/12/2026)

Demande de Paul : voir le prénom et la fiche du client en survolant (ordinateur) ou en touchant (téléphone, tablette) une réservation, et pouvoir la modifier. Aucun changement de base ni de route nouvelle.

- `BulleReservation.tsx` (le pop-up et `useBulle`, ses gestes), place calculée par `placerBulle` (`src/lib/menuFlottant.ts`). Un seul à la fois. Le type de pointeur décide, pas la largeur : à la souris il s'ouvre après 350 ms sur la ligne ou la table occupée, reste ouvert quand la souris va dedans, et un clic le fixe ; au doigt ou avec Entrée (sur le nom du client, qui est un bouton) il s'ouvre fixé. Échap ou toucher à côté le ferme, le clavier revient au nom ou à la table. Seul un vrai mouvement de la souris ouvre un pop-up : une ligne qui arrive sous une souris immobile (molette, pop-up ou menu qui se ferme) n'ouvre rien (`memePoint`).
- Sur un écran de moins de 768 px de large, ou très bas, c'est une feuille en bas de l'écran ; ailleurs un cadre à côté du pointeur, jamais sur sa ligne tant que la place le permet.
- **Toucher la ligne n'ouvre plus la modification** : elle est dans le pop-up (« Modifier la réservation ») et dans le menu de la pastille d'état. La pastille, le bouton de geste rapide et la table libre gardent leur geste. Une table qui porte plusieurs réservations du service les liste d'abord sous le plan, au clic ; chacune ouvre alors son pop-up.
- **Actions dans le pop-up** (24/12/2026, demande de Paul, comme dans Zenchef) : une réservation touchée montre toutes les lignes du menu de la pastille (`lignesMenu`), avec leurs pictos (`Pictos.tsx`) ; au survol, seulement modifier, fiche client et appeler. Les onglets de la liste ont aussi leur picto. « Verrouiller la réservation » n'existe pas : il faudrait une colonne en base.
- **Temps passé à table** (24/12/2026, demande de Paul) : sur une table du plan, « 1h36 · 4 p » remplace l'heure d'arrivée une fois les clients « Assis » ou « À l'addition » ; aussi dans la liste et le pop-up. L'instant est noté par le serveur au passage à « Assis », dans `etablissement_params` (clé `reservations_assises` : identifiants et instants, effacés après 36 heures), donc sans nouvelle colonne. Règles dans `src/lib/reservationsAssises.ts`. L'addition ne remet pas le temps à zéro et n'en invente pas ; « Annuler » après un mauvais appui le retrouve (`reprise`) ; repasser d'« Arrivé » à « Assis » le fait repartir.
- **Un seul bouton d'état par ligne** (24/12/2026, demande de Paul) : à droite, il dit l'état actuel et ouvre le menu ; le bouton de l'étape suivante a disparu. Sur téléphone, le menu monte en tiroir (`MenuFlottant`, `tiroir`) ; ailleurs il s'ouvre près du bouton. Les états sont des tuiles à leur couleur, texte plus foncé, contour à l'appui ; les mêmes dans le pop-up. « Annuler » reste quelques secondes sur la ligne.
- Il s'affiche tout de suite avec ce que la liste sait, puis lit la fiche (`GET /api/reservations?client=`) à l'ouverture seulement, gardée une minute. Fiche illisible : il le dit, il ne laisse pas croire qu'il n'y a pas d'allergie. Les venues ne comptent pas la visite en cours et suivent le compte de la liste ; un changement enregistré fait relire la fiche.
- **Prénom** : une réservation liée à une fiche et sans prénom montre celui de la fiche si le nom de famille est le même et que les civilités notées ne se contredisent pas (`avecPrenomFiche`, champ d'écran `prenom_fiche`). Rien n'est écrit : en modification, le champ Prénom reste vide et le montre en gris.
- **Numéro du client** : champ de texte à clavier de chiffres (`inputMode="tel"`), nommé comme une recherche, pour que l'iPhone n'y mette pas le numéro de l'employé. Ne pas le repasser en `type="tel"`.

## Surlignement, plus de liseré (24/12/2026)

Demande de Paul : aucun trait de couleur sur le côté, un surlignement comme une table choisie. Dans tout le module, un état ou un choix se montre par `surligne`, `messageEtat` ou `ligneSurlignee` (`src/components/ui/charte.ts`) : fond très pâle et bord fin tout autour, plus la pastille d'état. Une ligne de tableau n'a que le fond (`ligneSurlignee`) : le bord dessinait un rectangle anguleux dans le bloc arrondi. Les tuiles du haut du cahier ont un fond uni (`unie` de `Tuile`) ; le dégradé reste celui des autres modules. Horaire plein : rouge très pâle ; presque plein : ocre très pâle ; choisi : terracotta pâle et bord épais, la pastille « plein » restant visible. Le trait sous l'onglet actif reste. Dans la liste, l'état se change par la case d'état (le liseré, qui ouvrait aussi le menu, n'existe plus).

## La fiche d'une réservation (refaite le 24/12/2026)

Demande de Paul : une prise de réservation plus jolie et plus facile, d'après l'écran de téléphone de Zenchef. Aucun changement de base ni de route.

- **Présentation** : `FicheReservation.tsx`, dans la même `Fenetre` que la fiche client. Tout l'écran sur téléphone, grande fenêtre ailleurs, bouton principal collé en bas. Quand le clavier de l'écran s'ouvre, la fenêtre se loge au-dessus (`useClavier` de `commun.tsx`, qui vaut pour toutes les grandes fenêtres) et son résumé du haut s'efface ; sur un téléphone couché, titre et boutons défilent alors avec le reste. Champs en 16 px (sinon l'iPhone agrandit la page), cibles de 44 px au moins.
- **Nouvelle réservation, deux temps** : « Quand » (couverts, date, service, zone, horaires), puis « Qui et où » (numéro d'abord, client reconnu, nom, table, détails). Le résumé en haut ramène au premier temps sans rien perdre. À partir de 1 000 px de large, les deux temps sont côte à côte, sans parcours.
- **Modifier, client de passage** : tout sur la même page. Sur petit écran, une modification montre l'horaire retenu et « Changer d'horaire ».
- **Horaires** : chaque ligne porte les couverts qui arrivent face à la limite du créneau, et les couverts à table à cette heure face aux places. Le second compteur est calculé par `couvertsPresents` (`reservationsPlan.ts`) avec les durées de table, même règle que `tablesPrises`. Les places sont l'abri, plus le jardin quand il est ouvert et que ses places sont réglées, sans les zones réglées « fermée » sur ce service (`placesOuvertes`) ; les couverts à table se comptent sur ces mêmes zones, écrites sous les horaires. Un couvert encore noté dans une zone fermée n'y est donc pas : c'est l'alerte de la fiche qui le signale. Orange à partir de 80 %, rouge à 100 % (`remplissage`). Un horaire plein se choisit quand même : une alerte le dit. Le signe d'interdiction : créneau fermé à la réservation en ligne.
- **Date hors de la semaine affichée** : la fiche lit elle-même la semaine de cette date (même route GET, toutes les 30 secondes), avec sa météo. Si la lecture échoue, elle le dit et n'affiche aucun chiffre.
- **« Autres »** touché sans choisir de date ne garde plus aujourd'hui en silence : la date est réclamée.
- **Options rares** : lignes repliées qui montrent leur valeur. « Prise par » reste en vue tant que le réglage l'exige et qu'il n'était pas déjà noté.
- **Champs qui manquent** : écrits au-dessus du bouton avant l'envoi ; toucher le bouton mène au premier. Fermer avec une saisie en cours pose la question ; ce que la fiche client a rempli seule ne compte pas comme une saisie.
- **Modifier n'écrit pas l'e-mail tout seul** : l'adresse de la fiche client ne se reprend qu'à la création. Reprise en modification, elle s'enregistrerait avec le reste et pourrait faire partir une confirmation.
- **« Voir les tables de »** (cadre Table) ne fait que filtrer les tables montrées ; la zone de la réservation se change par la ligne « Zone », ou avec la première table posée.

## Table attribuée d'office, table trop petite, pictos (24/12/2026)

Demandes de Paul après essai : une réservation de 10 enregistrée sans table ni zone, une de 8 posée sur une table de 2. Aucun changement de base. Règles pures dans `src/lib/reservationsPlacement.ts`, partagées par l'écran et le serveur.

- **À la création** (client de passage compris), dès que date, heure et couverts sont connus, la proposition de `proposerTables` et sa zone sont retenues sans appui de plus : « Attribuée automatiquement » dans le cadre Table, et dans le résumé. Elle se recalcule quand l'heure, les couverts, la date, la zone demandée, le client (tables préférées) ou le cahier changent. Toucher une table, écrire un numéro ou « Sans table pour l'instant » arrête l'attribution ; le bouton « Placer » la remet. Rien ne convient : la fiche le dit avant l'enregistrement.
- **Zone** : la zone demandée (ligne « Zone ») est la seule contrainte. Sans préférence, la zone enregistrée est celle de la table, écrite entre parenthèses. Demander, après un choix à la main, une zone où aucune des tables choisies ne se trouve relance l'attribution dans cette zone (création) ; en modification la table reste et la fiche dit « La table 7 est en salle, pas sous les pergolas. ».
- **Table touchée sur le plan** (`attribuerTables`, `depart`) : gardée tant que la réservation y tient, elle compte comme un choix à la main. Trop petite : le groupe du plan qui la contient, prévu pour ce nombre et libre ; sinon la proposition habituelle, dans sa zone d'abord. Une phrase l'explique. Demander une autre zone fait oublier la table touchée.
- **En modification** : rien ne se déplace d'office. Sans table, ou si la sienne est prise ou trop petite, la proposition s'offre en un appui ; rien de libre dans la zone, une autre est proposée, écrite sur le bouton.
- **Deux postes** : la création envoie `attribution_auto`, `zone_voulue` et `table_depart`. Le serveur (`src/app/api/reservations/placement.ts`) relit le cahier sous le bail de la journée, le même que la réservation en ligne, garde la table si elle est libre, sinon en reprend une par la même règle, et rend `attribution` ; un message dit la table retenue. Bail impossible à obtenir : l'enregistrement se fait sans lui. Cahier ou plan illisible : rien n'est enregistré, et c'est dit. Une table choisie à la main n'est jamais remplacée et ne passe pas par le bail : si elle est déjà prise, la fiche prévient seulement.
- **Trop petite** (`tropPetit`) : capacité = somme des places, ou maxi déclaré d'un groupe composé exactement de ces tables s'il est plus grand. En dessous, l'enregistrement est refusé, à l'écran et sur le serveur (400), sauf « Placer quand même » (`placer_quand_meme`), qui vaut pour ces tables et ce nombre de couverts et n'est pas gardé en base. En modification, contrôlé seulement si les couverts ou la table changent : une réservation ancienne trop serrée garde ses notes et ses états modifiables. Reprise dans la fiche depuis la liste d'attente, une annulation ou « terminée », elle est contrôlée à l'écran ; le serveur, et donc les boutons rapides du cahier, ne refusent jamais un simple changement d'état. Table absente du plan, ou état qui n'occupe pas de table : pas de blocage.
- **Pictos** dans la barre du haut du cahier, 44 px : écrou (Réglages), livre (Fichier clients), bonhomme qui marche (Client de passage, dessiné dans `Cahier.tsx`, lucide n'en a pas), bonhomme avec un plus (Nouvelle réservation). Mêmes droits et liens ; le nom se lit au survol.
- **Zone et numéro sans le mot « table »** (`ouEnBref`) : « Salle · 50 + 60 » dans le pop-up, la liste sur téléphone, les résumés, le menu d'état, « À savoir » sous le plan et la fiche client. Le mot reste quand il n'y a pas de zone, dans les phrases, les e-mails et la page publique.
- Vérifié sur une fausse base (règles et route) et dans un navigateur avec un faux serveur (320 à 1 280 px). Pas essayé sur la vraie base ni sur un vrai iPhone ou iPad ; le croisement de deux postes est testé par une table prise entre-temps, pas par deux envois réellement simultanés.

## Ordre des zones et heures d'ouverture des tables (24/12/2026)

Demande de Paul : un ordre d'attribution par zone, un ordre des zones, et des tables ouvertes seulement à certaines heures pour regrouper le deuxième service. Aucun changement de base. Tout est dans Réglages, « Plans de salle ».

- **Choix de la table** (`proposerTables`, la même règle pour la fiche, le serveur et le site). Table préférée du client d'abord. Sinon, zone par zone dans l'ordre réglé (départ : Salle, Pergolas, Jardin ; le jardin seulement s'il est ouvert) : 1. une table ou un groupe à la bonne taille (couverts entre mini et maxi) ; 2. si aucune zone n'en a, une table plus grande ; 3. des tables voisines réunies. Dans une zone : moins de places vides, table seule avant un groupe, table qui se libère juste avant, puis la liste de la zone. Le jardin ouvert suit donc l'ordre des zones ; avant, il ne servait qu'en dernier recours. Exception en ligne : un client qui a répondu « Non » au jardin n'y est placé que s'il ne reste rien à l'abri.
- **Les mini comptent** : une table de 4 dont le mini est 1 est « à la bonne taille » pour deux, et passe avant une table de 2 de la zone suivante.
- **Deuxième service** (`regrouperServices`, allumé au départ) : une table est reprise d'abord si une réservation du même service la quitte au plus 45 minutes avant (`RENOUVELLEMENT_MINUTES`). Un groupe compte si toutes ses tables se libèrent ainsi.
- **Atelier, chaises et groupes (25/12/2026)** : l'atelier dessine les mêmes chaises que le plan du service (`Chaises`, `TableDuPlan.tsx`). « Tourner » sert à toutes les formes : un rectangle échange largeur et profondeur, une carrée ou une ronde bascule `tournee` (champ facultatif de la table dans `reservations_plan`, aucun changement de base). Dans « Groupes de tables », les tables du groupe brillent en terracotta et les autres s'atténuent.
- **Ordre des tables** : trois listes à l'écran, une seule en base (`reservations_plan`, champ `ordre`, format inchangé). `ordreParZone` la découpe en gardant les rangs déjà saisis. Le cadre s'enregistre par la route du plan, avec sa version ; le même écran est dans l'atelier. Sur un plan jamais enregistré, enregistrer l'ordre enregistre aussi le plan de départ : le cadre le dit.
- **Heures d'ouverture** (`heuresTables`) : une règle = une zone ou des tables, un service, des plages d'heures D'ARRIVÉE (bornes comprises), des jours. Sans règle : ouverte à toute heure. Plusieurs règles sur la même cible s'ajoutent ; règle de table et règle de zone : il faut les deux. Un groupe est ouvert si toutes ses tables le sont. Une plage hors des horaires du service est signalée, pas refusée.
- **Tables par identifiant** : renommée, une table garde sa règle ; retirée, elle en sort (nettoyée à l'enregistrement suivant du cadre). Une table recréée sous le même numéro n'a plus de règle. Une règle illisible est ignorée en entier : dans le doute, ouvert.
- **Table fermée** : jamais attribuée d'office, ni gardée à la revérification du serveur, ni proposée par le site. À la main, l'équipe peut la prendre : la fiche prévient et propose une table ouverte. Nouvel horaire proposé au client : si sa table est fermée à cette heure, l'employé est prévenu avant l'envoi, et l'acceptation laisse la réservation sans table, à replacer. Rien d'ouvert : la fiche cite les heures. Sur le plan, « Arrivée à » (visible s'il y a une règle ce jour-là sur ce service) grise les tables fermées ; sans heure choisie, les règles se lisent dessous.
- **Réservations sans table** (`avecPlacees`) : situées sur une table ouverte, et à défaut sur une fermée, pour ne pas compter une place de trop en ligne.
- Vérifié par des tests (règles et route des réglages) et dans un navigateur avec de fausses données (390, 820 et 1 440 px). Pas essayé sur la vraie base ni sur un vrai téléphone ou iPad.

## Mise en page du cahier (24/12/2026)

Demande de Paul, sur le modèle de Zenchef : la liste à gauche, le plan à droite, sans marge vide. Règles dans
`src/lib/reservationsCahier.ts` (tests `reservationsCahier.test.ts`).

- **Deux volets** dès 1100 px, ou 1000 px en paysage (`useDeuxVolets`) : la page prend la hauteur sous le bandeau et ne
  défile pas, chaque volet défile seul. En dessous (iPad debout, téléphone), la liste seule, la page défile, la barre reste
  en vue ; « Plan de salle » l'ouvre en plein écran, « Liste » ou Échap ramène où l'on était.
- **« Total »** (25/12/2026, demande de Paul, en ligne) : à côté de Midi et Soir, la journée entière. La liste montre les deux services sous leurs titres, les compteurs et les couverts s'additionnent, sans places en face (elles servent aux deux). Le plan reste sur un service, avec son propre choix. L'impression sort une feuille par service.
- **Une seule barre** : jour, « Aujourd'hui » si on est ailleurs, Midi ou Soir, couverts face aux places, pictos. Toucher la
  date ouvre le calendrier, avec les couverts de chaque jour de la semaine affichée (le mois, lui, ne les donne pas).
- **Service** : le même pour la liste et le plan. Au départ, celui de l'heure qu'il est, ou l'autre s'il est fermé et vide
  (`serviceDuJour`). Un choix à la main tient d'un jour à l'autre, jusqu'au changement de moment (midi, soir,
  lendemain) ; pour un autre jour qu'aujourd'hui, jusqu'au lendemain (`choixTient`).
- **Couverts face aux places** : les places à l'abri ; en rouge dès qu'une zone déborde, même si le total passe. Le détail
  par zone et l'autre service se lisent au survol ou à l'appui.
- **Onglets** : Total, À venir, En salle, En attente, Terminées. Total montre tout, y compris les annulées, et dit combien ne
  sont pas comptées. Le filtre revient à Total au changement de jour ou de service. Une réservation qui en sort après un
  geste est annoncée en bas, avec l'onglet où la retrouver et « Annuler » pendant huit secondes.
- **En-tête de créneau** : réservations, couverts qui arrivent face à la limite, couverts à table face aux places, nouveaux
  clients. Ces chiffres sont ceux du créneau entier, même quand la liste est filtrée. Un créneau écoulé compte à table ceux
  qui ont fini depuis, sur leur temps de table prévu.
- **Recherche** (loupe) : nom, prénom ou deux chiffres du numéro au moins, dans toute la journée, midi et soir. Elle se fait
  dans la page, rien n'est envoyé.
- Le numéro du client n'est plus sur la ligne : il est dans le pop-up. « Sans table » est au-dessus de la salle.

## Fermeture à un service près (24/12/2026)

Demande de Paul : « on est ouvert ce midi, fermé ce soir ». Aucun changement de base : deux champs de plus, `duService` et `auService`, sur chaque fermeture de la clé `reservations`.

- **Une seule règle**, `fermetureCouvre` : du service de début au service de fin, bornes comprises. Une fermeture sans ces champs vaut du midi du premier jour au soir du dernier. Tout passe par `reglesDu` (cahier, semaine, fiche, réservation en ligne, places ouvertes, nouvel horaire proposé) ; le rappel lit `fermetureDu`.
- **À l'écran** : la ligne sous la barre du jour dit « fermeture exceptionnelle le soir (motif) ». La semaine du calendrier n'écrit « Fermé » que si midi et soir le sont. En ligne, la date reste proposée avec les seuls horaires du service ouvert.
- **Réglages** : Midi ou Soir à chaque bout, la phrase entière en dessous. La fin avant le début (même jour, du soir au midi) est refusée à l'écran et sur le serveur (400).
- **Page restée ouverte sur l'ancienne version** : elle n'envoie pas les services. Si une fermeture enregistrée commence un soir ou finit un midi, son envoi est refusé (409, « rechargez la page ») au lieu de l'élargir. Une saisie gardée dans le navigateur sans services n'est pas reprise.
- **Rappel de la veille** : aucun pour une réservation d'un service couvert par une fermeture exceptionnelle. Pour une privatisation notée comme fermeture, les réservations de ce service n'ont donc pas de rappel.

## Noms sur le plan (24/12/2026)

- Une table occupée montre le nom, l'heure et les couverts, remplie à la couleur douce de l'état, son numéro en pastille au coin. Le nom : « Prénom Nom » (une ou deux lignes), sinon « P. Nom » (une ou deux lignes), sinon le nom seul, coupé avec « … » s'il le faut ; entier dans le pop-up et pour un lecteur d'écran.
- Deux réservations sur la même table le même service : deux moitiés, chacune avec son pop-up et son geste. Au-delà, « +1 » ouvre la liste sous le plan. Une réservation terminée n'est plus montrée sur la table.
- La salle entière tient dans son volet tant qu'il reste 64 px par mètre ; en dessous elle passe à 72 px par mètre et défile de côté au lieu de devenir illisible.

## Glisser une réservation, interchanger deux tables (24/12/2026)

Pour toute l'équipe du cahier. Souris : après 6 px ; doigt et stylet : appui long de 350 ms. Échap ou un lâcher hors d'une table annule. Un appui long relâché sans bouger ouvre la réservation. Près d'un bord, la salle et le plan défilent. « Changer de table » dans le pop-up donne la même chose au clavier. Les réservations « Sans table » se glissent aussi.

- **Où elle va** (`destinations`) : une réservation d'une table va sur la table visée. Sur plusieurs tables, d'un bloc : le groupe du plan qui contient la table visée et convient, sinon cette table si elle suffit, sinon des voisines, sinon refus expliqué. Sans table : la table visée si elle suffit, sinon le groupe, sinon les voisines. Ce qui est entièrement libre passe avant ce qui dérange quelqu'un.
- **Libre** : placée, « Annuler » pendant huit secondes. **Trop petite, bloquée, fermée à cette heure, zone fermée sur ce service (réglage, saison, pluie annoncée)** : la raison, puis « Placer quand même ». **Prise** pendant ce temps de table : « Interchanger les tables », « Attribution automatique » (sa zone d'abord, si elle est ouverte), « Annuler ».
- **Interchanger** (`echangeEntre`) : chacune prend toutes les tables de l'autre, seulement si chacune y tient et qu'aucune troisième réservation ne gêne ; sinon la ligne est grisée avec la raison (une table en commun, par exemple).
- **Serveur** : relit la journée sous le bail habituel, vérifie table, heure et couverts attendus, et n'écrit que si la ligne est encore ainsi. Une table prise n'est jamais forcée. Si la seconde écriture d'un échange échoue, la première est remise. Après une panne, l'écriture incertaine est défaite aussi ; si même cela échoue, le message demande de vérifier les tables. « Annuler » passe par la même route et refuse si la place a été reprise depuis ; une réservation qui partageait déjà la table avant le geste ne gêne pas (`avec`).
- Seules `table_label` et `zone` changent (la zone suit la table) : heure, état, confirmation, horaire proposé et rappel restent. Aucun e-mail au client.
- Vérifié par des tests (règles, route sur une fausse base) et dans un navigateur avec un faux serveur et des noms inventés (390, 820, 1 180 et 1 440 px ; souris, doigt simulé, clavier). Pas essayé sur un vrai iPhone ou iPad, ni sur la vraie base, ni avec deux postes réels au même instant.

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
- 23/12/2026 : fichier clients (liste, recherche, création) **sans aucun changement de base**. Réservé aux managers et à la direction, parce que c'est l'accès à tout le fichier (près de 24 000 fiches) ; l'équipier garde la fiche d'une réservation.
- 23/12/2026 : la recherche se fait dans la base par expressions régulières (`match`, `imatch` de PostgREST), ce qui permet d'ignorer accents et casse sans extension ni colonne. Chaque caractère tapé est neutralisé puis la valeur est mise entre guillemets : une virgule ou une parenthèse tapée ne peut pas ajouter de condition. Vérifié le 23/12/2026 sur une base d'essai jetable avec PostgREST 12 (données fictives), pas sur la vraie base.
- 23/12/2026 : recherche d'un numéro : français et entier, il est comparé à l'identique sous son écriture +33… ; à partir de 4 chiffres, il est cherché comme début de numéro (06…, +33…) ou n'importe où dans le numéro. Un numéro étranger, même long, est toujours cherché comme un début (on ne sait pas s'il est fini). Une saisie en « 00… » est cherchée à la fois comme indicatif et comme chiffres du milieu d'un numéro.
- 23/12/2026 : « Habitués » = 5 venues et plus (depuis le 24/12/2026 : tant qu'aucun niveau n'est réglé), cahier et avant le cahier ensemble. Les venues d'avant le cahier sont filtrées dans la base ; celles du cahier sont recomptées à chaque demande, avec des bornes (10 000 venues relues, 120 clients ajoutés, les plus venus d'abord) et un avertissement à l'écran si elles sont atteintes.
- 23/12/2026 : création d'une fiche : nom et téléphone obligatoires (le numéro désigne la fiche), accords e-mail et SMS notés avec leur date, pas de blocage à la création (il se règle sur la fiche, avec sa question). Refusée pour Piccola Mia, comme l'import.
- 23/12/2026 : l'accord SMS se lit et se change sur la fiche client, comme l'accord e-mails (Oui note la date, Non l'efface), pour qu'un accord noté puisse être retiré sans passer par la base.
- 23/12/2026 : l'import ne retire rien de ce que l'équipe a posé sur une fiche du cahier : un client bloqué le reste, un accord (e-mails ou SMS) déjà à Oui garde sa valeur et sa date, et l'accord SMS, comme « bloqué » et l'accord e-mails, ne se pose qu'au premier import qui touche la fiche.
- 23/12/2026 : le tableau du fichier clients ne s'affiche qu'à partir de 1 300 px de large ; en dessous (iPad couché compris) la liste est en cartes, faute de place à côté de la barre latérale.
- Aucun numéro de téléphone du restaurant n'est écrit dans le code : il se saisit dans les réglages.
- 26/12/2026 : le catalogue des étiquettes va dans `etablissement_params` plutôt que dans une table : c'est un réglage de l'établissement, petit, écrit rarement, et cela évite une table et ses règles d'accès. Les fiches ne portent pas d'identifiant d'étiquette : le rattachement par le nom reprend sans rien changer les 24 000 fiches importées.
- 26/12/2026 : palette fermée de huit teintes sobres pour les catégories (charte : pas de couleur libre dans une page) ; les états gardent leur sens (rouge pour Avertissement, ocre pour Allergies).
- 26/12/2026 : « Autres » est traité comme réservé pour un équipier. Sinon, retirer « Liste noire » du catalogue la rendrait visible de tous.
- 26/12/2026 : la carte des plats habituels est celle de la caisse (`popina_products`, touches actives), pas les fiches techniques : c'est ce que le client commande, sous le nom que la salle tape, avec les vins au verre, les cocktails et les boissons, et la synchronisation de la caisse rend inactive une touche retirée. Les fiches (`kitchen_recipes`) mêlent préparations et brouillons et n'ont pas les boissons ; la cave (`wines`) n'a que les bouteilles. Les messages de cuisine (catégorie « MESSAGES ») sont écartés.
- 26/12/2026 : « assez grande » pour une table préférée veut dire que ses places couvrent le groupe ; le minimum de la table n'est pas regardé (deux personnes à leur table de quatre : c'est leur préférence).
- 26/12/2026 : aucun « statut » de client calculé (pas de seuil inventé) : les étiquettes VIP se posent à la main. Depuis le 24/12/2026, des niveaux selon les venues existent, avec les seuils publiés par Zenchef, modifiables dans les réglages.
- 24/12/2026 : feuille de service sur papier, un secours si l'appli ou internet tombe : le jour et le service affichés, sans rien demander au serveur, avec l'heure d'édition et celle de la dernière lecture du cahier. Le total est celui du cahier (demandes en attente comprises, liste d'attente exclue). Lignes préparées par `feuilleService` (`reservationsFeuille.ts`). Le bouton est au bas de la liste : la barre du haut est pleine sur iPad et sur téléphone..
- 24/12/2026 : « Prend les réservations » (`salle.prise_reservations`), dans les exceptions de permissions de la fiche employé, cochée par défaut pour tous. Décochée, la personne n'est plus proposée dans « Prise par ». Ce n'est pas un droit d'accès : le cahier reste réglé par `salle.reservations`..
- 24/12/2026 : dans la liste, une information = un picto et un texte court (zone, jardin si beau, date et heure de prise, prénom), sans pastille pour l'équipe. Volet étroit (téléphone, iPad couché) : sous le nom, et les tables dans une colonne grisée à droite, l'une sous l'autre quand il y en a plusieurs. D'après une capture de Zenchef..
- 24/12/2026 : bouton d'état à gauche, haut et plein, picto seul (choisi par Paul parmi quatre maquettes). Une couleur différente par état et une pour le retard : `COULEUR_ETAT` et `COULEUR_RETARD` (`reservationsSurTable.ts`), les mêmes dans la liste, le plan, le tiroir et la fiche client..
- 24/12/2026 : supprimer une réservation est réservé aux managers et à la direction ; les autres ont « Annulé », qui garde la trace..

## Pièges à éviter

- **`NEXT_PUBLIC_SITE_URL`** : sans cette variable (en https) ni celle de l'hébergeur (`VERCEL_PROJECT_PRODUCTION_URL`), aucun lien de suivi n'est fabriqué, aucun rappel ne part, et la proposition d'horaire est refusée. Les e-mails de confirmation partent alors sans lien.
- **Autres variables** : `RESEND_API_KEY` (sans elle aucun e-mail ne part), `RESEND_FROM` (sinon une adresse d'expéditeur par défaut écrite dans `courriel.ts`), `CRON_SECRET` (sans elle le rappel ne tourne pas), `SUPABASE_SERVICE_ROLE_KEY` (sert aussi de secret aux empreintes des essais).
- Hors production (aperçu Vercel, poste local), les e-mails ne partent que vers le domaine interne (`envoiGardeFou.ts`) : un essai vers une adresse extérieure répond « non envoyé », ce n'est pas une panne.
- Le code tolère des migrations non appliquées (jeton, journal, proposition, colonnes d'import) : l'écran marche « comme avant » et certaines fonctions répondent 409. Un comportement étrange peut donc venir d'une migration manquante.
- Les réglages ne s'écrivent que par `ecrireReglages` (garde de version) ; ne jamais faire un upsert direct sur `etablissement_params` pour la clé `reservations`.
- Le plan de salle montré tant qu'aucun n'est enregistré est un plan de départ écrit dans le code, pas une donnée de la base.
- **Plan de salle entier à l'écran (26/12/2026, demande de Paul).** La salle se réduit pour tenir dans le volet, en
  largeur et en hauteur, jusqu'à 38 px par mètre (`PX_PAR_METRE_TIENT` dans `PlanSalle.tsx`) ; en dessous (téléphone,
  écran très bas), elle garde une taille lisible et défile, comme avant. « Arrivée à » est dans la barre des salles ;
  sa phrase d'aide est passée en info-bulle.
- Le jeton ne doit jamais sortir vers le cahier : passer par `lignes.ts` pour lire une réservation.
- Le PUT du plan n'est pas une transaction : il défait à la main en cas d'échec.
- Supprimer une réservation l'efface sans trace : managers et direction seulement, bouton caché aux autres et 403 dans le DELETE. L'équipe passe par « Annulé ». En ligne depuis le 24/12/2026.
- Feuille de service : `FeuilleService.tsx` est posée directement dans `<body>` (portail) et l'impression masque tous les autres enfants de `<body>`. Ne pas la remettre dans l'appli ni en `position: fixed` : elle serait masquée, coupée à une page ou prise par les règles génériques de `globals.css`. Ses `!important` répondent à ceux des tableaux de `globals.css`.
- Feuille de service : elle ne porte que ce que le cahier a déjà lu (notes, étiquettes de la réservation, VIP). Une allergie notée seulement sur la fiche du client n'y est pas ; le pied de page le dit. Elle porte des noms, des numéros et les étiquettes que voit la personne qui imprime, y compris les réservées pour un manager : à ne pas laisser traîner.
- `src/lib/origineSite.ts` n'est pas utilisé par les réservations (il sert aux invitations d'accès) ; les réservations utilisent `origineLiens`, plus strict, sans repli.
- Une adresse de contact est écrite en dur dans `reservationsPublic.ts` (réponse aux e-mails, messages de refus) : la changer demande une modification du code.
- Fichier clients : ne jamais poser dans un filtre `.or()` un texte tapé sans passer par `filtresRecherche` (`reservationsFichier.ts`). Ne pas remplacer `imatch` par `ilike` : `%`, `_` et `*` y redeviendraient des jokers.
- Fichier clients : la recherche lit toute la table à chaque frappe validée (pas d'index dédié). Correct pour 24 000 fiches ; si le fichier grossit beaucoup, un index de recherche serait un changement de base à faire passer par la discussion Sécurité.
- Fichier clients : la « dernière visite » ne vient que du cahier (l'ancien outil n'a pas transmis cette date) ; le tri est par dernière mise à jour de la fiche, et un import relancé remet à jour les fiches qu'il réécrit.
- Fichier clients : venues et « Déjà pas venu » de la liste sont lus par tranches de 1 000 réservations (la base n'en rend jamais plus par lecture), 5 000 au plus par page, avec un avertissement à l'écran au-delà. Ne pas revenir à un simple `.limit()`.
- Entre le serveur et Supabase, les filtres d'une lecture (mot cherché, numéro) sont dans l'adresse de la requête : c'est le fonctionnement de l'API de la base. Ce que les journaux du projet Supabase en gardent n'a pas été vérifié. L'éviter demanderait une fonction en base appelée en POST : un changement de base, à faire passer par la discussion Sécurité.
- La lecture d'une fiche par son numéro (`GET /api/reservations/clients?telephone=…`, depuis une réservation) pose encore le numéro dans l'adresse de la route ; depuis le fichier clients elle passe par l'identifiant.
- `reservation_clients` (cahier) et `clients` (événementiel) sont deux fichiers séparés, sans lien entre eux.
- Fenêtres empilées : `useEchap` (`commun.tsx`) tient une pile ; Échap et Tab n'agissent que sur la fenêtre du dessus. Une fenêtre ouverte par-dessus une autre se rend à côté d'elle, pas dedans.
- Étiquettes : toute nouvelle route qui rend une fiche doit passer par `lireFicheClient` (qui filtre selon le rôle) ; ne jamais rendre la colonne `etiquettes` brute à un équipier. Seule autre lecture : les propositions, qui filtrent avec `etiquettesVisibles` puis ne gardent que VIP et Allergies.
- Étiquettes d'une réservation : toute nouvelle route qui rend une réservation passe par `pourCahier` avec le rôle de l'appelant ; ne jamais rendre la colonne brute à un équipier.
- Option : tout nouvel e-mail au client sur une réservation doit d'abord regarder `sousOption`.
- Étiquettes : le catalogue ne s'écrit que par `PUT /api/reservations/etiquettes` (garde de version). La table `etablissement_params` est aussi écrite depuis le navigateur par d'autres domaines (`src/lib/etabParams.ts`) : voir « À vérifier ».
- Étiquettes : un import Zenchef relancé réécrit les étiquettes d'une fiche encore marquée « importée » ; un renommage fait sur ces fiches peut donc être défait par un nouvel import (le renommage ne retire pas la marque d'import, pour ne pas figer 24 000 fiches).
- Étiquettes : le renommage relit le fichier par pages (10 000 fiches par appel au plus) et n'écrit une fiche que si elle n'a pas changé depuis sa lecture ; les fiches « sautées » se reprennent en relançant. Il ne change pas la date de la fiche (l'ordre du fichier clients en dépend) : un renommage tombé dans l'instant entre la lecture et l'écriture d'une fiche par un autre poste n'est donc pas vu par la garde du PATCH.
- Tables préférées : elles sont rangées par nom. Renommer ou retirer une table dans l'atelier ne suit pas dans les fiches clients : le nom devenu inconnu est ignoré par `proposerTables` et signalé à la lecture de la fiche (`tables_hors_plan`).
- Plats habituels : la caisse n'a pas de colonne d'établissement (c'est celle de Bello Mio) ; la carte est vide pour Piccola Mia.

## Liens avec les autres domaines

- **Pilotage / Objectifs** : places partagées (table `objectifs`).
- **Météo** : `meteo_daily` pour le jardin.
- **Équipe et accès** : autorisation `salle.reservations`, rôles, prénoms des employés.
- **Paramètres** : catalogue `src/lib/parametres.ts` (cadres des réglages, étiquettes des clients, fichier clients, import clients).
- **Cuisine / caisse** : la carte des plats habituels lit les touches actives de `popina_products` (lecture seule, sans prix).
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
- **Accords SMS** : repris à l'import, notés à la création d'une fiche et modifiables sur la fiche, mais aucun envoi de SMS n'existe dans le code.
- **Import et refus noté dans le cahier** : un refus (Non, sans date) ne se distingue pas de « jamais demandé ». Au premier import, une fiche du cahier restée à Non reçoit donc l'accord du fichier Zenchef s'il y en a un. À trancher par Paul : faut-il ne poser aucun accord du fichier sur une fiche créée dans le cahier ?
- **Fichier clients (23/12/2026)** : écrans non regardés dans un navigateur (ni téléphone, ni tablette, ni ordinateur) et routes jamais appelées sur la vraie base ; à faire en aperçu avant fusion. Les deux nouvelles routes sont à faire relire par la discussion Sécurité.
- **Sous-menu « Fichier clients » des réglages** : toujours réservé à la direction (il porte l'import) ; un manager arrive au fichier par le cahier ou par Paramètres. À ouvrir aux managers si Paul le souhaite.
- **`/clients`** : la page n'ouvre qu'à la direction, alors que `src/lib/rbac.ts` l'annonce aux managers ; la table `clients` est lisible par tout compte connecté (règle de la migration de mars 2026). À trancher.
- **`menuFlottant.ts`** annonce un test `menuFlottant.test.ts` qui n'existe pas ; le placement est testé dans `reservationsMenu.test.ts`.
- **Branche `origin/fidelite-clients`** (un commit du 27/11/2026, non fusionné) : page `/fidelite` « Programme de fidélité » de Piccola Mia, en lecture seule, pour managers et admins ; elle lit une base extérieure par `/api/fidelite/[fn]` sans rien copier, et attend trois variables (`FIDELITE_SUPABASE_URL`, `FIDELITE_SUPABASE_ANON_KEY`, `FIDELITE_JETON`). Six fichiers, 288 lignes. Abandonnée ou en attente : inconnu.

- **Propositions, niveaux et surlignement (24/12/2026)** : essayés dans l'appli complète branchée sur une base locale avec des clients fictifs (390, 820, 1180 et 1280 px). Pas essayé sur un vrai iPad ou un vrai téléphone, ni sur le vrai fichier de 24 000 fiches (temps de réponse de la recherche à regarder).
- **Pop-up, prénom et bandeau (24/12/2026)** : manœuvrés dans un navigateur (390, 820, 844 couché et 1 700 px, souris, doigt simulé et clavier) avec le cahier entier mais un faux serveur et des données fictives. À essayer sur un vrai iPhone et un vrai iPad, surtout le remplissage automatique du numéro, qui dépend d'iOS.
- **Allergies importées** : si les fiches portent des mots absents du catalogue (« Allergènes », « Amandes »…), un équipier ne les voit pas tant que Paul ne les a pas rangés dans la catégorie Allergies.
- **Prise enrichie et liste du jour (27/12/2026)** : liste, plan, fiche et sous-menu « Étiquettes » regardés dans un navigateur (390 à 1440 px) avec des réponses fictives, hors de l'appli complète. La route du cahier est testée sur une fausse base. La migration et son retour arrière ont été essayés sur une base PostgreSQL locale, table réduite. À vérifier sur une vraie copie de la base : la lecture groupée de `lireClientsPeriode` (deux comptes de réservations par client).
- **Étiquettes et préférences (26/12/2026)** : la fiche client, le sélecteur, le fichier clients et la fiche de réservation ont été regardés et manœuvrés dans un navigateur (390, 820, 1180 et 1440 px) avec des réponses de serveur fictives, hors de l'appli complète ; le sous-menu « Étiquettes » a seulement été affiché (390, 820 et 1440 px), sans enregistrer. Aucune route n'a été appelée sur une base ; seules les règles pures sont testées. La migration `reservation_clients_preferences` est appliquée depuis le 24/12/2026 ; avant cela, elle, son retour arrière et leur double passage ont été essayés sur une base PostgreSQL locale, sur une table réduite.
- **Fiche de réservation (24/12/2026)** : regardée et manœuvrée dans un navigateur (390, 820, 1180 et 1440 px) avec le cahier entier mais un faux serveur et des données fictives, hors de l'appli complète. Le clavier de l'iPhone a seulement été simulé : à essayer sur un vrai iPhone et sur l'iPad de l'accueil.
- **Règles d'accès de `etablissement_params`** : elles ne sont pas décrites dans le dépôt (seule une règle restrictive pour les clés du planning l'est). Si un compte connecté peut lire ou écrire cette table depuis le navigateur, un équipier pourrait lire le catalogue entier (des noms d'étiquettes, aucune donnée de client) ou décocher « réservée » sans passer par la route. À faire vérifier par la discussion Sécurité ; le remède serait une règle restrictive sur les clés `reservations%`, comme `cle_planning_admin`.
- **Équipiers et étiquettes** : ils peuvent désormais poser les étiquettes des catégories ouvertes (« Ne pas accepter », « Impolis »… dans le catalogue de départ). À confirmer par Paul, catégorie par catégorie.
- **Catalogue de départ** : les étiquettes réellement portées par les fiches importées n'ont pas été relues (aucun accès à la base) ; celles qui s'écrivent autrement (« Allergènes », « Alcool », « Amandes »…) tomberont dans « Autres » jusqu'à ce que Paul les range.

## Répétition générale sur une base locale (24/12/2026)

Le vrai serveur de l'appli sur une base Postgres locale et jetable (migrations du dépôt, noms fictifs, aucune clé d'e-mail) :

- 26 puis 70 prises envoyées par deux comptes, jusqu'à dix à la fois : toutes enregistrées, jamais deux groupes sur une table au même moment, jamais une table trop petite. Les 16 laissées sans table n'avaient plus de table possible.
- États, temps à table, reprise, deux gestes au même instant (un seul passe, l'autre reçoit 409), client de passage, échange de tables, « Placer quand même », suppression refusée à un équipier, champs obligatoires, accès sans connexion refusé.
- Migration `20261227100000` : sans elle, le cahier marche et refuse les champs concernés sans rien écrire ; ajoutée sur une base de 99 réservations, aucune ne change ; retour arrière essayé.
- Un iPad et un téléphone (navigateurs simulés) sur la même soirée : prise, arrivée, connexion coupée annoncée.

Pas couvert : la vraie base, un vrai iPhone ou iPad, les e-mails, la météo.

## Vérifié dans la vraie base le 23/12/2026 (lecture seule, à la passation)

- Les tables `reservations`, `reservation_clients`, `reservation_journal`, `reservation_verrous` existent, ainsi que les trois colonnes de proposition d'horaire : les migrations sont appliquées.
- 2 réservations et 1 fiche client en base : le cahier n'est pas encore en service réel.
- Non regardé : si la réservation en ligne est ouverte dans les réglages, et les variables réglées chez l'hébergeur.
