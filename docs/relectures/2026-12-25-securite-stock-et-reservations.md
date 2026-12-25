# Relecture Sécurité : stock et réservations (25/12/2026)

Par la discussion Sécurité (domaine 9). Lecture seule : rien n'a été fusionné, aucune migration appliquée, la vraie base
a seulement été lue (droits, règles d'accès, comptages ; aucun contenu de client).

Verdicts : **bon**, **à corriger** (fichier et ligne), **décision de Paul**.

## A. Stock : branche `claude/optimistic-fermi-xytu27` (tête `a13dfe14`)

| Point | Verdict |
|---|---|
| `src/lib/stock/accesServeur.ts` (`responsableStock`) | **Bon.** Compte actif, établissement vérifié, puis direction ou manager. |
| `stock/sync-ventes` | **Bon.** |
| `stock/movements` (POST) | **Bon pour l'accès** (aucun écran n'appelle l'écriture, pas de régression). Voir le point 1. |
| `stock/commandes-theoriques` | **Bon.** Prix du colis, coût et total masqués côté serveur à qui ne voit pas les montants. Le seuil de franco reste rendu : mineur, accepté. |
| `stock/auto-doses` | **À corriger**, points 1, 2 et 3. |
| Migration `20261229100000_commande_articles_remis_sur_le_bon.sql` | **Bon**, mais voir le point 4. |

À corriger avant fusion :

1. `src/app/api/stock/auto-doses/route.ts:18` et `src/app/api/stock/movements/route.ts:53` : la fiche produit est cherchée
   par `etablissement_id` seul. En vraie base, 309 produits sont partagés entre les deux établissements (colonne
   `establishments`) et 21 touches de caisse actives sont liées à un produit dont l'établissement est Piccola Mia, alors
   que la caisse Popina est celle de Bello Mio. Avec la règle de la branche, un manager de Bello Mio ne peut plus doser
   ces 21 touches ni ajuster un produit partagé. Accepter aussi un produit dont `establishments` contient l'établissement courant.
2. `src/app/api/stock/auto-doses/route.ts` : conflit de fusion avec `main` (la route y a reçu un `roleDenied` le
   25/12). Refusionner `main` et garder `responsableStock`, plus strict.
3. `src/lib/__tests__/gardesRoutes.test.ts` (dans `main`) : ajouter `responsableStock` à la liste `GARDE`, sinon le test
   échoue pour `auto-doses` et `sync-ventes`.
4. Migration des trois articles : en vraie base, les trois lignes sont déjà à `hors_bon = false` (lu le 25/12). La
   migration ne changerait donc rien. À confirmer avec la discussion Commandes : déjà appliquée, ou devenue inutile ?
   Le script de retour, lui, les retirerait du bon : ne pas le lancer sans savoir.

## B. Réservations : branche `claude/bold-babbage-hxekuh` (tête `bf78b46f`)

| # | Point | Verdict |
|---|---|---|
| 1 | Route ouverte `POST /api/public/appels` | **Bon.** Chemin exact et POST seulement dans le filtre ; code de 256 bits, empreinte seule en base ; 404 identique pour code mal formé, inconnu ou table absente ; écriture seule ; établissement tiré du code ; heure future refusée ; 60 appels nouveaux par minute au plus ; aucun numéro au journal. |
| 2 | Migration `20261228120000` | **Bon.** Transaction ; protection par ligne active sans règle ; droits retirés aux visiteurs et aux comptes connectés ; fonction à chemin fixé, exécutable par le serveur seul ; retour arrière correct. Non relancée par moi (essayée en local par Réservations). |
| 3 | Migration `20261228140000` | **Bon.** Table fermée (serveur : lecture et ajout seulement) ; le déclencheur n'écrit jamais le contenu du nom, du numéro, de l'adresse, de la note ni des étiquettes ; une erreur du déclencheur n'empêche pas d'enregistrer une réservation. `reservation_journal` n'a aucun droit pour visiteurs ni comptes connectés en vraie base : les deux colonnes ajoutées restent au serveur. |
| 4 | `GET /conservation`, `DELETE /clients?id=` | **Bon.** Direction seulement, bornés à l'établissement, des nombres seulement pour la première ; refus s'il reste une réservation à venir ; reprise possible après une panne. |
| 5 | Effacement de nuit | **Bon.** Toutes les requêtes sont bornées à l'établissement ; plancher de douze mois tenu à la lecture (`reservationsDonnees.ts:21` et `:69`), donc même si le réglage est écrit hors de la route ; éteint tant que `purge` n'est pas exactement vrai. Mineur : la nuit où les réservations anciennes sont finies, jusqu'à 500 réservations et 500 fiches peuvent partir (1 000 lignes, pas 500). |
| 6 | Cadre « donnees » de `etablissement_params` | **À corriger (base), voir ci-dessous.** |
| 7 | Routes publiques de réservation et de suivi | **Bon.** Seuls sortent la société, l'adresse de contact, la durée et « téléphone branché ou non ». Rien d'un client. |
| 8 | Canal de réveil Realtime | **Bon, risque accepté.** Signal vide, nom au hasard rendu aux seuls comptes du cahier et renouvelé chaque nuit. Vérifié en vraie base : aucune règle Realtime, aucune table de réservation publiée. Qui tient le nom du jour peut faire relire les écrans (une fois par seconde au plus), sans rien apprendre. |

### Point 9 : le test des accès (`gardesRoutes.test.ts`)

La route `public/appels/route.ts` est **acceptée** par la Sécurité (point 1). Le test échoue parce qu'elle n'est pas dans
sa liste des routes ouvertes : c'est voulu, une route ouverte se déclare. À ajouter **sur la branche Réservations**, avec
la route (dans `main`, la ligne ferait échouer le test tant que la route n'y est pas). La liste est comparée dans l'ordre
alphabétique : la ligne se place entre `client-error` et `public/reservations` :

```ts
  "public/appels/route.ts", // appels envoyés par Ubefone : code secret de 256 bits dans l'adresse, écriture seule, 404 tant que la table manque
```

L'accord de Paul pour la mise en ligne reste à donner, comme prévu dans l'ordre ci-dessous.

### Point 6 : ce que dit la vraie base

Règles de `etablissement_params` lues le 25/12/2026 :

- Lecture : tout compte connecté qui a l'établissement, toutes clés confondues.
- Écriture : managers et administrateurs de l'établissement, toutes clés (sauf quatre clés du planning, administrateurs).
- Un équipier ne peut donc pas écrire la clé `reservations` depuis le navigateur. **Un manager le peut**, en contournant
  la route : il peut allumer l'effacement automatique et ramener la durée à douze mois, alors que la route le réserve à
  la direction. Le plancher de douze mois et la limite par nuit tiennent quand même.
- Correction proposée (changement de base, donc sauvegarde et accord de Paul) : une règle restrictive qui réserve au
  serveur l'écriture des clés `reservations%`, sur le modèle des clés du planning. À vérifier d'abord : aucun écran ne
  doit écrire ces clés directement. En attendant, risque limité aux managers.
- Hors sujet mais vu au passage : la clé `ms_salaires_simules` de cette table est lisible par tout compte connecté de
  l'établissement, équipier compris. Contenu non lu. À traiter par la discussion Sécurité (règle 11).

### Avis sur les risques

- **Code secret dans l'adresse** : acceptable. Refaire l'adresse quand une personne qui a accès à Vercel ou au compte
  Ubefone s'en va. Décision de Paul.
- **Bandeau en mode tablette** : Paul avait d'abord choisi « le cahier seulement », puis a tranché autrement le même
  jour (25/12/2026) : **le bandeau s'affiche partout dans l'application, tablette comprise, et l'iPad doit aussi
  prévenir quand l'application est fermée.** La branche relue affiche déjà le bandeau sur toutes les pages : rien à
  retirer. Risque accepté par Paul : sur une tablette partagée, le nom et le numéro de qui appelle sont vus de qui passe devant.
  - Application fermée : cela ne peut être qu'une notification de l'iPad (l'application doit être installée sur l'écran
    d'accueil et les notifications acceptées sur cet appareil). Ce n'est pas le bandeau : elle arrive avec quelques
    secondes de retard et ne disparaît pas seule à la fin de l'appel. Travail nouveau pour la discussion Réservations,
    à relire par la Sécurité avant mise en ligne.
  - Conditions de la Sécurité pour cette notification : elle s'affiche sur l'écran verrouillé, avant le code de la
    tablette. Décidé par Paul le 25/12/2026 : elle porte **le nom et le numéro** de qui appelle, rien d'autre (ni
    allergie, ni « client bloqué », ni étiquette, ni nombre de venues). Envoyée seulement aux appareils d'un compte qui a le cahier, de l'établissement appelé.
    Aucun nom ni numéro dans les journaux.
- **Sauvegardes** : **décidé par Paul le 25/12/2026 : les sauvegardes se gardent 7 jours, puis s'effacent.**
  Trois suites, aucune faite à ce jour :
  - Le script de sauvegarde est sur le Mac de Paul (`~/sauvegarde-supabase/`), hors du dépôt : il n'efface rien
    aujourd'hui. Il faut y ajouter l'effacement des sauvegardes de plus de 7 jours. Aucune session ne peut le faire à
    distance : commande à donner à Paul, ou script à relire avec lui.
  - Le texte public (`src/lib/reservationsDonnees.ts:118`) dit « quelques semaines de retard » : à remplacer par
    « quelques jours » sur la branche Réservations.
  - Non vérifié : les sauvegardes que garde Supabase de son côté, et leur durée.
  - À savoir : avec 7 jours, une erreur dans la base découverte plus d'une semaine après ne peut plus être réparée par
    une sauvegarde. Une sauvegarde lancée avant un changement de base reste donc à garder le temps de vérifier ce changement.

### Alerte du 25/12/2026 : l'existence des sauvegardes est à vérifier

Paul a dit le 25/12/2026 : « Je n'ai pas de sauvegarde. » `CLAUDE.md` et la fiche du domaine 9 disent au contraire que
les sauvegardes existent et que la restauration a été testée le 23/12/2026. Vérifié le même jour : l'organisation
Supabase est en offre gratuite, qui ne garde **aucune sauvegarde automatique**, pour la base de l'appli comme pour celle
de la carte de fidélité. Si le dossier `~/sauvegarde-supabase/` du Mac de Paul n'existe pas ou est vide, il n'y a donc
aucune copie de la base.

Tant que ce point n'est pas éclairci : **aucun changement de la vraie base**, donc aucune des migrations ci-dessous.
La durée de garde de 7 jours ne s'applique qu'une fois une sauvegarde en place.

### Ordre de mise en ligne confirmé

1. Décisions de Paul ci-dessus (code dans l'adresse ; sauvegardes : 7 jours, décidé ; la tablette est tranchée : bandeau partout, notification à préparer à part).
2. Refusionner `main` dans la branche, relancer les contrôles.
3. Accord de Paul, sauvegarde lancée par Paul.
4. Migration `20261228120000` (appels). La `20261228140000` (historique) peut suivre ou attendre : le code tolère son absence.
5. Fusion.
6. Avant de coller l'adresse chez Ubefone : relever de vrais messages (appel décroché puis raccroché, appel manqué, transfert).

### Non vérifié par cette relecture

Aucune migration relancée, aucun écran ouvert, aucun vrai appel. Les routes internes des appels, de la téléphonie et de
l'historique ont été lues (accès et bornes corrects) mais pas leurs écrans. Les tests de la branche n'ont pas été relancés ici.

## C. Cave : branche `claude/magical-fermi-96kjqq` (commit `0ffd1548`)

Relecture demandée par la discussion Cave, à la demande de Paul. Script
`supabase/migrations/20261230100000_cave_vins_liaison_produit.sql` et son retour arrière.

**Verdict : bon.** Rien à corriger.

- Une seule colonne écrite (`vins.ingredient_id`), dans une transaction, seulement si elle est vide et si le produit existe.
  Rejouer le script ne change rien. Aucune table, colonne, règle d'accès, fonction ni route.
- Les deux fichiers portent la même liste de 23 paires, sans doublon. Le retour ne vide le lien que s'il est encore
  celui posé par le script.
- Vérifié en lecture seule sur la vraie base le 25/12/2026 : 23 vins trouvés, tous à la carte, tous sans lien ;
  23 produits trouvés, tous différents, tous de Bello Mio, aucun déjà relié à un autre vin ; chaque nom de vin correspond
  bien au nom de son produit ; aucun déclencheur sur la table `vins`.
- Non vérifié : le script n'a tourné sur aucune base d'essai (ni chez la Cave, ni ici) ; l'écran de la cave n'a pas été ouvert.
- Application : bloquée comme tout changement de base par l'alerte sur les sauvegardes ci-dessus, puis accord de Paul.
