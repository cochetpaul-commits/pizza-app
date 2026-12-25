# Relecture : « Qui appelle », avec Ubefone

## En bref

- **Objet** : relecture de la branche `claude/eloquent-brahmagupta-913xee` avant fusion. Elle ajoute la route ouverte
  `POST /api/public/appels`, la migration `20261228120000_reservation_appels`, le bandeau « qui appelle » et la liste
  des appels. La migration `20261228100000_reservations_suites_visite` (déjà dans `main`) a été relue en même temps.
- **Date** : 25/12/2026.
- **Commit relu** : `63d1e84b`, tête de la branche. Le travail lui-même est dans `d429bd6a` (« Réservations : qui
  appelle, avec Ubefone ») ; viennent ensuite une fusion de `origin/main` (`ea071615`) et `63d1e84b`, qui ne change
  qu'une ligne de documentation. Point de départ : `7f0a4ff9` (`origin/main`). 22 fichiers changés.
- **Pour qui** : la discussion « Réservations », qui corrige la branche, et la discussion « Sécurité », qui relit la
  route ouverte (règle 10 de `CLAUDE.md`).

### Méthode

- Six relecteurs, un par angle : route publique ; migration des appels ; migration des suites de visite ; routes
  internes ; écrans et projet ; règles et tests.
- Chaque constat de ces six relecteurs (40 constats) a été repris par un vérificateur, qui a cherché à le démentir
  dans le code. Son verdict : « confirmé » (retrouvé dans le code), « plausible » (le code le permet, mais il faut
  une condition non vérifiable ici), ou « réfuté ». La gravité donnée plus bas est celle retenue par le vérificateur.
- Un dernier passage a cherché ce que personne n'avait regardé. Ses sept constats **n'ont pas été contre-vérifiés** :
  ils sont marqués « non contre-vérifié » et leur gravité est celle donnée par ce seul relecteur.
- Ce compte rendu a ensuite été contrôlé contre le journal de la relecture. Les lignes de code citées pour les trois
  points importants et pour les points mineurs ont été relues : fichier et ligne sont justes. Ce contrôle de
  lecture ne vaut pas contre-vérification des scénarios.
- Un vérificateur a posé un fichier de test temporaire dans sa copie de relecture pour rejouer des cas, puis l'a
  supprimé. Rien n'a été enregistré ni envoyé. Il l'a signalé lui-même.

### Ce qui n'a pas été fait

- Sept constats sur 47 n'ont pas été contre-vérifiés, dont deux des quatre constats importants (points importants 2
  et 3 ci-dessous).
- La documentation d'Ubefone n'a pas été lue : la page était inaccessible (refus 403). Tout ce qui est dit d'Ubefone
  vient du code et de l'exemple de message recopié dans le test.
- Aucun vrai message d'Ubefone n'a été relevé.
- Rien n'a été essayé sur une base : aucune des deux migrations n'a été lancée, même en local.
- Aucun écran n'a été ouvert dans un navigateur. La vérification en trois tailles (règle 14) reste à faire.
- Non lus non plus : les règles d'accès réelles de `etablissement_params`, le réglage Realtime du projet Supabase,
  le rôle des comptes tablette, les droits par défaut du schéma public, ce que gardent les journaux de l'hébergeur.

### Conclusion

1. Aucun constat n'est classé au-dessus d'« important ». Les accès des tables, les droits de la fonction et le
   filtre global ont été relus sans défaut.
2. Quatre constats importants sont à traiter avant la mise en ligne. Deux décrivent le même défaut : cela fait trois
   points (fin d'appel, ordre de mise en ligne, numéros de téléphone). Le premier est contre-vérifié (plausible) ; les
   deux autres ne sont pas contre-vérifiés.
3. Ordre conseillé : relecture Sécurité et accord de Paul, sauvegarde, migration `20261228120000`, puis seulement la
   fusion.

En chiffres : 47 constats dans le journal, 1 réfuté, 46 retenus, écrits ici en 41 points après réunion des doublons.

## État de la production

Fait établi le 25/12/2026 par lecture seule de la base de production :

- Aucune des deux migrations n'est appliquée (`20261228100000_reservations_suites_visite` et
  `20261228120000_reservation_appels`).
- La contrainte `reservation_journal_type_check` accepte dix types.
- L'index `reservation_journal_envoi_unique_idx` couvre demande, confirmation et rappel.
- Les tables `reservation_telephonie` et `reservation_appels` et la fonction `noter_appel_reservation` n'existent pas.
- Le journal a 4 lignes.
- La migration `20261228100000` et son code sont déjà dans `origin/main`.

Conséquence pour le code des suites de visite, déjà en production sans sa migration (angle qui a lu `suites.ts` et
`courriel.ts`) :

- Aucun e-mail d'après visite ne part. L'envoi réserve d'abord sa ligne au journal ; la base la refuse (les types
  « absence » et « avis » ne sont pas connus) ; avec `journalExige`, rien n'est expédié.
- Il n'y a donc pas d'envoi répété chaque jour, et l'absence de l'index ne joue pas.
- Les deux envois sont éteints par défaut. Éteints, la tâche ne lit rien en base.
- Les allumer par l'écran est refusé (409) tant que la base n'est pas à jour : la route fait un essai d'écriture au
  journal avant d'accepter.
- La migration, quand elle sera appliquée, ne peut pas échouer sur les 4 lignes existantes. Elle se fait dans une
  seule transaction, sans moment sans index. Elle est rejouable.

Pour les appels, tant que la migration `20261228120000` manque : la tâche quotidienne, la lecture des appels, la
lecture du branchement et l'écran de réglage tolèrent l'absence des tables. La création d'adresse et l'essai
répondent 409. Seule la route publique répond 500 (voir le point important 2).

## Points importants

### 1. Un appel décroché peut rester « en ligne » une heure après la fin

- **Où** : `supabase/migrations/20261228120000_reservation_appels.sql:65` et `src/lib/reservationsAppels.ts:37`
  (deux constats, angles « migration des appels » et « règles et tests », réunis).
- **Défaut** : pour un message de fin (`completed`), `lireEvenement` ne rend l'heure de décroché que si le message
  porte `answer_at` et désigne une personne. Or la fonction SQL refuse de terminer une ligne déjà décrochée quand la
  fin arrive sans heure de décroché (ligne 65). La ligne reste « décroché », et la ligne 69 rafraîchit `maj_le`.
  Le test du projet prend justement comme cas normal un `completed` sans `answer_at`, sans passer par la règle SQL.
- **Scénario** : un serveur décroche, parle, raccroche. Si le message de fin d'Ubefone ne reprend pas `answer_at`,
  ou désigne le menu vocal ou un groupe, `regrouperAppels` donne l'appel « en ligne » pendant 60 minutes. Le bandeau
  reste affiché avec la fiche du client sur tous les écrans du cahier. Cas inverse, plus incertain : un appel
  transféré serait figé « fini » alors que le second poste parle encore.
- **Correction proposée** : relever de vrais messages (appel décroché puis raccroché) et confirmer ce que porte le
  `completed`. Au minimum, ne pas rafraîchir `maj_le` quand le message reçu est un « fini » ignoré. Ajouter un test
  qui rejoue sonnerie, décroché, fin jusqu'à la situation « répondu », en passant par la règle SQL.
- **Verdict** : plausible, gravité « important » gardée par les deux vérificateurs. Tout dépend de la forme réelle
  des messages, non vérifiée. Ce qui tempère : la règle est voulue (commentaire de la migration), le bandeau a un
  bouton « Fermer ». Un vérificateur ajoute : si Ubefone donne un identifiant par poste, la règle de la ligne 65 ne
  sert pas son but et ne fait que créer ce risque.

### 2. Fusionner ouvre la route publique en production avant la relecture Sécurité et avant la migration

- **Où** : `src/middleware.ts:36`.
- **Défaut** : `main` part seule en production. Dès la fusion, le filtre laisse passer sans connexion
  `POST /api/public/appels`, alors que la documentation de la branche dit « à relire par la discussion Sécurité » et
  que les tables n'existent pas. Aucun interrupteur ne garde la route fermée : c'est l'existence de la table qui en
  tient lieu.
- **Scénario** : la branche est fusionnée pour montrer le bandeau à Paul ; la migration attend l'accord et la
  sauvegarde. Pendant ce temps, toute requête portant un code bien formé déclenche une lecture en base, reçoit 500
  et écrit une ligne au journal de l'hébergeur. Chaque écran de l'équipe interroge aussi la lecture des appels
  toutes les dix minutes pour rien.
- **Correction proposée** : fixer l'ordre : relecture Sécurité et accord de Paul ; sauvegarde puis migration
  `20261228120000` (rien dans `main` ne lit ces tables ni cette fonction) ; ensuite seulement la fusion. Si la fusion
  doit passer avant, faire répondre 404 sans journal quand la table est absente.
- **Verdict** : non contre-vérifié. Le 500 quand la table manque est, lui, confirmé par deux autres angles (voir
  « Route publique » plus bas).

### 3. Numéros de téléphone : pas d'information des appelants, pas de trace écrite, sauvegardes au-delà de quatorze jours

- **Où** : `supabase/migrations/20261228120000_reservation_appels.sql:17`.
- **Défaut** : `reservation_appels` note le numéro de toute personne qui appelle, cliente ou non. Le dépôt ne
  contient aucune mention d'information ni de registre pour ce traitement. Les quatorze jours ne valent que pour la
  base vivante : les sauvegardes copient la table et ne sont pas effacées à quatorze jours.
- **Scénario** : un particulier appelle une fois pour un renseignement. Son numéro reste quatorze jours visible de
  toute personne qui a le cahier (accordé par défaut à toute l'équipe), puis sans limite de durée dans chaque
  sauvegarde faite pendant ces quatorze jours.
  S'il demande ce que le restaurant garde sur lui, rien ne permet de répondre ni de l'effacer des sauvegardes.
- **Correction proposée** : décision de Paul avant mise en ligne. Écrire dans les fiches des domaines 4 et 9 la
  finalité, la durée, qui voit la liste et le sort des sauvegardes ; ajouter une ligne dans l'information donnée aux
  clients. Au choix : sortir la table de la sauvegarde, ou accepter et noter la durée réelle ; réserver la liste aux
  responsables si Paul le préfère ; filtrer la ligne appelée dès qu'une ligne personnelle existe chez Ubefone.
- **Verdict** : non contre-vérifié. Ce que fait le script de sauvegarde de ces tables n'a pas été contrôlé (il est
  hors dépôt). Le constat cite aussi un appel vers un poste personnel affiché sur tous les écrans : la fiche du
  domaine 4 (ligne 188) dit que le compte Ubefone ne sert qu'à Bello Mio et que la ligne appelée n'est pas contrôlée.

## Points mineurs

Chaque puce donne : l'endroit, le défaut, la correction, le verdict. Sauf mention, la gravité retenue est « mineur ».

### Route publique

- `src/app/api/public/appels/route.ts:20` et `src/app/api/reservations/telephonie/route.ts:46` (deux angles, réunis).
  Le code secret voyage dans l'adresse (`?cle=`) : il peut rester dans les journaux de requêtes de l'hébergeur et chez
  Ubefone. Qui le lit peut envoyer de faux appels, sans rien apprendre en retour.
  Correction : accepter un en-tête si Ubefone le permet ; sinon l'écrire comme risque accepté dans la fiche du
  domaine 9 et refaire l'adresse au départ d'une personne qui avait accès aux journaux.
  Verdict : plausible pour les deux (ce que garde l'hébergeur n'est pas vérifié). Un relecteur le classait
  « important », l'autre « mineur » ; les deux vérificateurs retiennent « mineur ».
- `src/lib/reservationsAppels.ts:21`. Aucune limite sur les faux appels d'un porteur du code, et une heure d'appel
  est acceptée jusqu'à 24 h dans le futur. Mille faux appels datés de demain passent devant les vrais dans la lecture
  limitée à 1000 : les vrais appels disparaissent des écrans. Refaire l'adresse n'efface pas les fausses lignes.
  Correction : refuser une heure future (tolérance de quelques minutes) ; plafonner les nouveaux appels par
  établissement et par minute. Verdict : confirmé, ramené d'« important » à « mineur » (il faut détenir le code). Le
  vérificateur conseille quand même de refuser l'heure future avant la mise en ligne.
- `src/app/api/public/appels/route.ts:23` et `:24` (deux angles, réunis). Pas de compteur d'essais : chaque code bien
  formé coûte une lecture en base. Et la lecture ne passe pas par `absentEnBase` : table absente (avant la migration
  ou après un retour arrière), la route répond 500 et écrit au journal à chaque message.
  Correction : répondre 404 sans journal quand la table manque ; compter les essais ratés comme pour le suivi public ;
  dans le script de retour, écrire l'ordre (vider l'adresse chez Ubefone d'abord). Verdict : confirmé pour les deux.
- `src/lib/reservationsAppels.ts:32`. Un `state` égal à « constructor », « __proto__ » ou « toString » passe le
  filtre et finit en 500. Rien n'est écrit en base. Correction : lire l'état avec `Object.hasOwn` ou une `Map`, et
  ajouter le cas aux tests. Verdict : confirmé.
- `src/app/api/public/appels/route.ts:27`. Sans `Content-Length`, le corps est lu en entier avant le contrôle de
  taille. Seul un porteur du code peut le faire. Correction : aucune nécessaire ; à noter.
  Verdict : confirmé, gravité retenue « aucune ».

### Migration des appels et fonction

- `supabase/migrations/20261228120000_reservation_appels.sql:7`. Pas de `begin` / `commit`. Si le fichier est lancé
  instruction par instruction et s'arrête au mauvais endroit, des tables ou la fonction restent un moment avec les
  droits par défaut. Correction : entourer le fichier de `begin; … commit;` et retirer les droits juste après chaque
  création. Verdict : plausible, ramené d'« important » à « mineur » (dépend de la façon d'appliquer ; les droits par
  défaut du projet ne sont pas vérifiés).
- `…reservation_appels.sql:63`. Un poste qui cesse de sonner peut faire passer l'appel pour manqué alors qu'il sonne
  ailleurs, si Ubefone donne le même identifiant aux postes successifs. Correction : laisser « sonne » rouvrir une
  ligne « fini » sans décroché ; tester les transitions en base locale. Verdict : plausible, ramené d'« important » à
  « mineur ». Le reste du code suppose
  au contraire une ligne par poste ; dans ce cas le défaut n'existe pas. À confirmer par un vrai appel.
- `…reservation_appels.sql:29`. Un identifiant d'appel réutilisé dans les quatorze jours rend le nouvel appel
  invisible, sans erreur. Correction : confirmer le format des identifiants ; sinon traiter comme nouvel appel un
  message nettement postérieur à la fin. Verdict : plausible. Le relecteur parlait d'identifiants peut-être UUID ; le
  vérificateur corrige : l'exemple du test porte un entier.
- `…reservation_appels.sql:12`. `cree_par` et `rappele_par` sans clé étrangère vers les comptes, contrairement à la
  table voisine. Correction : ajouter `references auth.users(id) on delete set null`. Verdict : confirmé, portée très
  faible (colonnes écrites par le serveur seul).
- `…reservation_appels.sql:56`. `fini_le` prend l'heure de réception, pas celle de l'événement : un message de fin en
  retard date mal la fin. Et l'en-tête ne cite ni l'état « non appliquée » ni le script de retour.
  Correction : accepter pour l'heure ; compléter l'en-tête. Verdict : confirmé.
- `…reservation_appels.sql:1`. Les deux migrations sont datées du 28/12 dans leur nom pour un travail du 25/12 ;
  l'en-tête ne dit pas l'ordre. Correction : garder les noms, écrire dans l'en-tête la date réelle, l'état, le script
  de retour et « indépendante de 20261228100000 ». Verdict : non contre-vérifié.

### Routes internes et canal de réveil

- `src/app/api/reservations/telephone.ts:35` (deux angles, réunis ; aussi `appels/route.ts:40` et
  `telephonie/route.ts:44`). Le canal qui réveille les écrans est public. Son nom est rendu à tout compte du cahier et
  ne change que si l'on refait l'adresse. Un ancien équipier qui l'a gardé peut, sans compte, savoir quand le
  téléphone sonne et faire relire les écrans (une fois par seconde au plus). Aucune donnée ne passe : le signal est vide.
  Correction : canal privé avec une règle d'accès Realtime, à relire par la Sécurité ; à défaut, pouvoir renouveler
  le nom du canal sans refaire le code secret, et l'écrire dans la documentation.
  Verdict : les deux vérificateurs ne disent pas la même chose : « plausible » pour l'un (dépend du réglage Realtime,
  non lu), « confirmé » pour l'autre. Tous deux retiennent « mineur » (un relecteur disait « important »). C'est un
  accès sans connexion au sens de la règle 10 : à trancher par la discussion Sécurité.
- `src/components/reservations/BandeauAppel.tsx:59`. Sans liaison Realtime, chaque écran relit toutes les 4 secondes,
  sur toutes les pages. Correction : vérifier en production que l'abonnement s'établit ; allonger le repli (10 à
  15 s) ou ne garder 4 s que sur le cahier. Verdict : plausible (choix écrit ; dépend du réseau et du réglage Realtime).
- `src/components/reservations/BandeauAppel.tsx:52`. Si la lecture est refusée (403) ou en panne (500), le bandeau
  redemande toutes les 15 secondes sans ralentir. Correction : allonger l'attente après un échec et cesser sur un 403.
  Verdict : non contre-vérifié.
- `src/app/api/reservations/telephonie/route.ts:44`. « Créer / Refaire l'adresse » et « Essai » depuis un aperçu
  Vercel ou un poste de développement agissent sur la vraie base : l'adresse en service cesse de répondre, ou un faux
  appel s'affiche en salle. Correction : refuser ces deux actions hors production ; au minimum l'écrire comme piège
  dans la fiche du domaine. Verdict : confirmé.
- `src/app/api/reservations/telephonie/route.ts:54`. Un appel d'essai reste « Appel entrant » cinq minutes sur tous
  les écrans, puis « Appel manqué » quatorze jours dans la liste. Correction : terminer l'essai tout seul après
  quelques secondes et le classer « Essai terminé ». Verdict : confirmé.
- `src/app/api/reservations/telephonie/route.ts:65`. « Débrancher » n'efface pas les appels déjà notés : les numéros
  restent jusqu'à quatorze jours et reviennent si l'on rebranche. Correction : effacer aussi les appels de
  l'établissement, ou le proposer, et le dire dans la confirmation. Verdict : non contre-vérifié.
- `src/app/api/reservations/appels/route.ts:37`. La lecture des réglages n'a pas de repli : si elle échoue, tout le
  bandeau et toute la liste échouent, alors qu'elle ne sert qu'à une pastille. Correction : même repli que la route
  des clients (`() => []`). Verdict : confirmé.
- `src/app/api/cron/reservations-rappel/route.ts:108`. Le ménage quotidien des appels est la dernière ligne de la
  tâche : il saute si la tâche s'arrête avant. Correction : le placer en premier, dans son propre `try`.
  Verdict : non contre-vérifié. À noter : l'angle « suites de visite » a lu cette même ligne et n'y a pas trouvé de
  défaut.

### Règles et tests

- `src/lib/reservationsAppels.ts:13`. Un état d'Ubefone non prévu est ignoré sans aucune trace ; la liste des quatre
  états n'a pas pu être comparée à la documentation. Correction : journaliser l'état inconnu (le mot seul) et valider
  la liste sur de vrais messages. Verdict : plausible, ramené d'« important » à « mineur » : une fin jamais reçue est
  déjà prévue (l'appel passe « manqué » après cinq minutes et reste « à rappeler »).
- `src/lib/reservationsAppels.ts:94`. Un essai fait avec le numéro d'un client fait disparaître son vrai appel « à
  rappeler » ; un vrai appel arrivé dans la minute après un essai devient lui-même « essai ». Correction : ignorer les
  essais dans `aRappeler` et ne jamais réunir un essai avec une vraie ligne. Verdict : confirmé.
- `src/lib/reservations.ts:937`. Un numéro international écrit sans « + » ni « 00 » devient un numéro masqué : pas
  de bandeau, jamais « à rappeler ». Correction : pour 11 à 15 chiffres sans préfixe, essayer avec « + » devant ;
  ajouter le test. Verdict : plausible (rien n'indique qu'Ubefone envoie ce format).
- `src/lib/reservationsAppels.ts:74`. La fenêtre de 60 secondes se compte depuis la première ligne du groupe : un même
  appel peut être coupé en deux, ou deux appels réunis ; la comparaison mêle l'heure d'Ubefone et celle de la base.
  Correction : tant que le groupe n'est pas fini, rattacher sans limite ; tester les bords. Verdict : plausible.
- `src/lib/reservationsAppels.ts:20`. Une heure sans fuseau est lue dans le fuseau du serveur (UTC chez l'hébergeur,
  selon le relecteur). Correction : refuser toute
  heure sans « Z » ni décalage, ou resserrer le garde-fou. Verdict : plausible (le seul format connu est en « Z ») ;
  l'effet annoncé est surévalué, il resterait une heure affichée fausse.
- `src/lib/__tests__/reservationsAppels.test.ts:8`. Des cas importants n'ont aucun test : l'état « attente », un
  `completed` portant `answer_at`, les bords des délais, un essai avec le numéro d'un vrai appel, et surtout la
  fonction SQL. Correction : ajouter ces cas, et rejouer une suite de messages jusqu'à la règle SQL (base locale).
  Verdict : confirmé. Le vérificateur contredit le relecteur sur un point : les écritures courantes des numéros sont
  déjà testées ailleurs (`reservations.test.ts`).

### Écrans, tablette et charte

- `src/components/reservations/BandeauAppel.tsx:27` (deux angles, réunis). En mode tablette, le bandeau et la liste
  suivent le droit du compte tablette, pas celui de la personne identifiée, et le bandeau s'affiche sur toutes les
  pages : nom, numéro, VIP et allergies, « Client bloqué ». `rappele_par` note le compte tablette, pas la personne.
  Correction : décision de Paul et de la Sécurité : pas de bandeau en mode tablette (ou seulement sur le cahier), ou
  contrôle du droit de la personne identifiée, ou retrait du cahier au compte tablette de la cuisine.
  Verdict : « confirmé » pour un vérificateur, « plausible » pour l'autre ; tous deux retiennent « mineur » (un
  relecteur disait « important »). C'est la règle déjà écrite du mode tablette ; ce qui est nouveau est l'affichage
  non demandé sur un écran partagé. Rien ne s'affiche tant que le pavé à code est là.
- `src/components/reservations/BandeauAppel.tsx:74`. Les boutons du bandeau quittent la page sans passer par la garde
  des changements non enregistrés : des réglages en cours de saisie sont perdus. Correction : appeler `peutSortir()`
  avant les deux `router.push`. Verdict : confirmé (ramené d'« important » à « mineur »).
- `src/components/reservations/ReglagesAppels.tsx:38`. L'adresse secrète reste affichée tant qu'on ne quitte pas le
  sous-menu, et se perd sans avertir si on le quitte avant de l'avoir collée. Correction : masquer après copie ou
  après quelques minutes ; prévenir à la sortie tant qu'elle n'est pas copiée. Verdict : confirmé.
- `src/components/reservations/BandeauAppel.tsx:37`. Réseau coupé : le bandeau garde le dernier état sans limite. Et
  la liste des appels (`ListeAppels.tsx:29`) ne se relit pas seule pour un appel masqué ou un « C'est fait » posé sur
  un autre poste. Correction : vider le bandeau si la dernière lecture réussie est trop ancienne ; faire relire la
  liste à chaque lecture du bandeau. Verdict : confirmé.
- `src/components/reservations/BandeauAppel.tsx:87` et `ListeAppels.tsx:77`. Charte : ombre et rayon propres au
  bandeau ; la ligne « à rappeler » est montrée par un fond seul, sans le bord fin du surlignement. Correction :
  reprendre l'ombre et le rayon des menus flottants ; utiliser le surlignement de la charte. Verdict : confirmé pour
  les valeurs ; l'ombre est en bonne partie désamorcée (les éléments flottants de l'appli en ont déjà une).

### Suites de visite (code déjà dans `main`)

- `src/app/api/cron/reservations-rappel/route.ts:101`. Après la migration, le seul verrou des envois est un réglage
  de `etablissement_params`, table écrite aussi depuis le navigateur et dont les règles d'accès ne sont pas dans le
  dépôt. Correction : faire vérifier par la Sécurité les règles d'accès de la clé `reservations` avant d'appliquer la
  migration `20261228100000`. Verdict : plausible, ramené d'« important » à « mineur » (règles réelles non lues ;
  lien limité à Google, un seul e-mail par adresse et par passage).
- `src/app/api/reservations/courriel.ts:60`. Le message d'absence peut partir deux fois si la trace « envoyé » ne
  s'écrit pas : une ligne « en cours » périmée est effacée et rejouée le lendemain. Correction : ne pas rejouer une
  ligne périmée pour « absence » et « avis ». Verdict : confirmé (peu probable).
- `supabase/retour-arriere/20261228100000_reservations_suites_visite_RETOUR.sql:7`. Le script de retour ne change pas
  `updated_at` : un enregistrement des réglages fait au même instant peut rallumer les envois. Il efface aussi
  l'historique des demandes d'avis. Correction : ajouter `updated_at = now()` ; lancer le retour hors de l'heure de la
  tâche. Verdict : confirmé, quasi théorique.
- `supabase/migrations/20261225100000_reservations_messages.sql:36`. Rejouer cette ancienne migration après la
  nouvelle remet la contrainte à dix types. Correction : l'écrire dans l'en-tête de `20261228100000`.
  Verdict : confirmé (il faut une erreur de manipulation).
- `src/app/api/reservations/courriel.ts:67`. Un refus de la base n'est visible que dans les journaux de l'hébergeur :
  la tâche répond 200 et l'écran affiche toujours « activé ». Correction : remplir le motif du compte rendu quand il
  y a des échecs et distinguer « migration à appliquer » d'une panne. Verdict : confirmé (aucun e-mail ne part à tort).
- `src/app/api/cron/reservations-rappel/suites.ts:30`. La demande d'avis ne regarde pas l'accord e-mail du client ;
  le message d'absence n'a pas de phrase pour ne plus le recevoir. Correction : décision de Paul avant d'allumer
  (tous, ou seulement qui a donné son accord), et qui pose l'étiquette quand un client répond.
  Verdict : confirmé ; c'est un choix écrit, pas un oubli.

### Documentation et suivi

- `docs/domaines/4-reservations-clients.md:24`. La fiche du domaine 4 n'est mise à jour qu'à moitié : les deux routes
  internes, les deux tables, la fonction et le ménage quotidien manquent dans les tableaux ; la fiche 9 ne cite pas
  les tables. Correction : compléter les trois tableaux, la fiche 9 et `SUIVI.md`. Verdict : confirmé.
- `src/middleware.ts:13`. Le commentaire dit encore « rien d'autre sous /api/public » alors que la branche ouvre
  `/api/public/appels` quelques lignes plus bas. `SUIVI.md` et `docs/BRANCHES.md` ne citent ni la branche, ni la route ouverte, ni les deux
  migrations en attente. Correction : corriger le commentaire, compléter les deux fichiers.
  Verdict : non contre-vérifié.

## Constats réfutés

- `docs/domaines/4-reservations-clients.md:313`, « une ligne sans rapport avec les appels est modifiée » (la mention
  « Total » passe à « en ligne »). Réfuté : « Total » est déjà dans `origin/main` ; c'est la fiche de `main` qui est
  périmée et la branche qui la corrige. Seule réserve : la réussite du déploiement n'a pas été vérifiée.

## Vérifié et trouvé correct

### Filtre global et route publique

- Le filtre n'ajoute qu'une ligne : seul `POST` sur le chemin exact `/api/public/appels` est ouvert. Les autres
  méthodes, un sous-chemin, et les routes internes des appels restent refusés sans connexion.
- La route n'exporte que `POST`. Elle est en écriture seule : elle ne lit aucune fiche client et répond toujours la
  même chose à un code valable. Code mal formé et code inconnu donnent le même 404.
- Le code fait 256 bits, tiré au hasard. La base n'en garde que l'empreinte. L'établissement vient de la ligne du
  code en base, jamais du message : impossible d'écrire chez l'autre restaurant.
- Ordre des contrôles : forme du code, taille annoncée, code connu, puis seulement lecture du corps.
- Message hostile : types inattendus écartés, identifiant borné, numéro normalisé, aucun champ libre copié en base.
- Les journaux écrits par le code ne portent que des codes d'erreur : ni numéro, ni message, ni adresse, ni code.

### Accès des tables et droits de la fonction

- Les deux tables ont leurs règles d'accès actives sans aucune règle ; les droits sont retirés aux visiteurs et aux
  comptes connectés. Seul le rôle de service lit et écrit, comme pour les tables voisines du cahier.
- La fonction a un chemin de recherche fixé ; son exécution est retirée à tous sauf au rôle de service. La rejouer
  garde ces droits.
- Le code n'appelle les tables et la fonction qu'avec la clé de service, côté serveur. Aucune lecture depuis le
  navigateur.
- La migration ne modifie rien d'existant. Elle est rejouable. Le script de retour est dans
  `supabase/retour-arriere/`, dans une transaction, dans le bon ordre.
- Fonction : pas d'interblocage ni de ligne invisible avec deux messages simultanés ; les doublons ne réveillent pas
  les écrans ; un appel décroché puis fini reste fini. La purge à quatorze jours est bornée à l'établissement et ne
  peut pas effacer l'appel en cours ; la tâche quotidienne la double.

### Routes internes

- Lecture des appels : compte connecté, permission du cahier, établissement vérifié, toutes les requêtes bornées à
  l'établissement. Ce qui est rendu d'un client ne dépasse pas ce que la route voisine des clients rend déjà.
- Étiquettes filtrées selon le rôle et réduites à VIP et allergies. Pas d'e-mail, pas de note, pas de montant.
- Créer, refaire, débrancher l'adresse et lancer un essai : réservés à la direction, contrôle côté serveur. L'adresse
  complète n'est rendue qu'une fois et n'est jamais relue.
- « Noter rappelé » : identifiants contrôlés, mise à jour bornée à l'établissement du compte.

### Ordre code / migration

- Code avant migration : tout tolère l'absence des tables, sauf la route publique (500). Migration avant code : rien
  dans `origin/main` ne lit ces tables ni cette fonction, aucun effet.
- Les deux migrations sont indépendantes et peuvent s'appliquer dans n'importe quel ordre.
- La fusion de `origin/main` dans la branche s'est faite sans conflit ; la branche n'a aucun retard sur `origin/main`.

### Écrans

- La page de la liste des appels est gardée par la permission du cahier. Tablette verrouillée : aucun bandeau sur le
  pavé à code. Pas de bandeau sur la connexion ni sur la page publique de réservation.
- Abonnement Realtime propre : désabonnement au démontage, pas de relecture en boucle, aucune lecture onglet caché,
  réponses en retard ou d'un autre établissement ignorées. Le signal est vide.
- Les adresses ouvertes par le bandeau ne portent que l'identifiant de l'appel. Les numéros ne sont pas gardés sur
  l'appareil (pas de cache des routes, magasin en mémoire seulement).
- Charte : couleurs d'état de `charte.ts`, pas d'emoji, pas de liseré de côté, cadre de réglage au modèle.
- Accessibilité du bandeau : zone annoncée, boutons de 44 px, focus non volé, caché à l'impression.

### Règles

- Numéros masqués, appels internes, menu vocal qui « décroche », fin jamais reçue, deux postes pour un même appel,
  rappel juste après avoir raccroché : comportements corrects, la plupart testés.
- Les appels sortants sont ignorés : « à rappeler » ne se lève qu'à la main ou par un nouvel appel du client. C'est
  une limite annoncée.

### Projet

- Aucune variable d'environnement nouvelle. `vercel.json` n'est pas modifié.
- Rien n'est envoyé à l'extérieur par la branche : aucun e-mail, aucun appel vers Ubefone.
- Aucun mot de passe, clé, code secret ni numéro réel dans les fichiers ajoutés.
- Contrôles lancés : `npx tsc --noEmit` sur tout le projet, aucune erreur ; `npx eslint --max-warnings 0` sur les
  fichiers de la branche, aucune remarque ; les 14 tests de `reservationsAppels.test.ts` passent.
- Tous les fichiers du diff ont été lus. Rien d'autre que ce qui est annoncé.

### Restent non contrôlés

- Si Ubefone vérifie l'adresse par une requête autre que `POST` avant de l'accepter (elle serait refusée par le
  filtre), s'il suit une redirection, et si une protection de l'hébergeur arrête ses envois.
- Le réglage Realtime du projet. Si les canaux publics y sont refusés, les écrans restent en relecture toutes les
  4 secondes.

## À faire avant la mise en ligne

1. Relever de vrais messages d'Ubefone (appel décroché puis raccroché, appel manqué, transfert, menu vocal) et
   corriger la fin d'appel (point important 1). Ajouter le test de la suite complète et essayer la migration sur une
   base locale.
2. Corriger la route publique : 404 sans journal quand la table manque ; heure future refusée ; état lu sans piège.
3. Mettre la migration `20261228120000` dans une transaction et compléter son en-tête.
4. Compléter la documentation : tableaux de la fiche 4, fiche 9, `SUIVI.md`, `docs/BRANCHES.md`, commentaire du filtre ;
   y écrire les risques acceptés (code dans l'adresse, canal de réveil) et le piège des aperçus.
5. Obtenir les décisions de Paul (section suivante).
6. Relecture par la discussion Sécurité : route ouverte, canal de réveil public, tablette, numéros de téléphone.
7. Vérifier les écrans en trois tailles avec des données d'essai.
8. Accord explicite de Paul, sauvegarde lancée par Paul, puis migration `20261228120000`.
9. Fusion dans `main`. Puis contrôler en production que la liaison Realtime s'établit et faire un vrai appel.

À part, pour les suites de visite : avant d'appliquer la migration `20261228100000`, faire vérifier par la Sécurité
les règles d'accès de `etablissement_params` pour la clé `reservations`.

## Décisions pour Paul

1. **Numéros de téléphone.** Comment informer les personnes qui appellent ? Qui voit la liste des quatorze jours :
   toute l'équipe qui a le cahier, ou seulement les responsables ? Les sauvegardes gardent les numéros plus de
   quatorze jours : l'accepter et l'écrire, ou sortir la table des sauvegardes ?
2. **Code secret dans l'adresse.** Accepté ou non ? Si oui, il peut être lisible par qui a accès aux journaux de
   l'hébergeur (non vérifié), et il faut refaire l'adresse quand une telle personne s'en va (et le nom du canal au
   départ d'un membre de l'équipe).
3. **Tablette partagée.** Le bandeau doit-il s'afficher en mode tablette ? Sur toutes les pages, seulement sur le
   cahier, ou jamais ?
4. Avant d'allumer les messages d'après visite : la demande d'avis part-elle à tous les clients, ou seulement à ceux
   qui ont donné leur accord pour les e-mails ?

## Suite donnée par la discussion Réservations (25/12/2026)

Travail fait sur la branche `claude/bold-babbage-hxekuh`, qui part de la branche relue. Rien n'est fusionné, aucune migration n'est appliquée, la vraie base n'a pas été touchée.

**Point important 1, fin d'appel.** Corrigé dans le commit `ff3d35b` (un « fini » sans heure de décroché termine l'appel, sauf dans les dix secondes qui suivent le décroché ; dans ce doute, l'écran tient l'appel pour fini au bout de cinq minutes). Ajouté ici : `reservationsAppelsBase.test.ts` rejoue l'appel entier en passant par la vraie fonction SQL, sur une base PostgreSQL locale : sonnerie, décroché, fin sans heure donne « répondu » ; doute des dix secondes ; fin au bout de cinq minutes au plus ; appel manqué puis repris ; menu vocal ; plafond par minute ; effacement à quatorze jours ; droits refusés aux visiteurs et aux comptes connectés. 11 cas sur 11. La migration `20261228120000` est passée deux fois de suite sans erreur sur cette base, et son retour arrière aussi.
La documentation d'Ubefone a pu être lue (centre d'aide) : quatre états, `ringing`, `answered`, `hold`, `completed` ; le même évènement peut arriver plusieurs fois. Elle ne dit pas si le message de fin reprend l'heure de décroché, ni si l'identifiant change d'un poste à l'autre. **Aucun vrai message n'a été relevé : cela reste à faire avant de brancher le téléphone.**

**Point important 2, ordre de mise en ligne.** La route répond 404, sans ligne d'erreur au journal, tant que la table manque (`ff3d35b`). Ajouté ici : `reservationsAppelsRoute.test.ts` (6 cas : code mal formé refusé sans lecture en base ; table absente ; panne de la base sans numéro au journal ; appel noté pour l'établissement du code). L'ordre reste : relecture Sécurité, accord de Paul, sauvegarde, migration `20261228120000`, fusion. Il est écrit dans les fiches 4 et 9, `SUIVI.md` et `docs/BRANCHES.md`.

**Point important 3, numéros de téléphone.** Finalité, durée, lecteurs, sort des sauvegardes et registre sont écrits dans la fiche 4 (« Données des clients ») et rappelés dans la fiche 9. La page de réservation porte désormais un texte d'information, avec un paragraphe « Quand vous nous appelez » dès que le téléphone est branché. Un client effacé à sa demande l'est aussi de la liste des appels. Décidé par Paul le 25/12/2026 : la liste des quatorze jours reste visible de toute l'équipe qui a le cahier. Restent des décisions de Paul : combien de temps les sauvegardes sont gardées ; annonce vocale ou non chez Ubefone.

**Non fait** : aucun vrai appel ; les points mineurs de cette relecture n'ont pas été repris un par un au-delà de `ff3d35b` ; le bandeau et la liste des appels n'ont pas été revus dans un navigateur dans cette discussion.
