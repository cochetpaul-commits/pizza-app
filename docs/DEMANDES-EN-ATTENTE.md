# Idées et demandes jamais terminées

Relevé fait le 23/12/2026, en lecture seule, à partir de la transcription de la discussion, des documents du dépôt et de l'historique git.

**Sources et limites.** La transcription disponible ne couvre en détail que la période du 25/11 au 23/12/2026 (392 messages). Tout ce qui précède n'y figure que sous forme d'un résumé. Pour la période d'avant, je me suis appuyé sur `AUDIT.md`, `docs/module-pate.md`, l'historique git (2 302 commits depuis décembre 2025) et les branches. Les réservations, la fidélité et l'événementiel ont été travaillés dans d'autres discussions : ce relevé y est donc incomplet (voir « Incertain »).

Les noms de personnes, de fournisseurs et les montants sont volontairement absents.

États utilisés : **jamais commencé** / **commencé puis laissé** / **fait en partie** / **proposé par l'assistant, jamais tranché** / **en attente du gérant**.

---

## 1. Cuisine et carte

1. **Recalcul automatique des coûts chaque nuit** — 26/11. *Commencé puis laissé* : la tâche de nuit avait été préparée puis bloquée ; convenu « seulement sur demande explicite ». Indice : réponse du 26/11 ; aucune tâche de recalcul dans `vercel.json`.
2. **Poids cuit pour le prix au kilo** (« je le rajouterai sur le cuit quand j'aurai des vrais chiffres ») — 25/11 puis 23/12. *Fait en partie* : la pesée est devenue facultative et est en ligne (migration `pesee_facultative`), mais un seul poids cuit est saisi sur environ 220 fiches. Une ancienne version reste sur la branche `claude/pesee-cuisson`, non fusionnée et dépassée par le changement de cap du 23/12.
3. **Produits comptés à la pièce (poids à 0 g) dans le poids des fiches** — 23/12. *Mis de côté par le gérant*. Le poids de ces fiches est sous-estimé, donc leur coût au kilo surestimé. Idem pour deux fiches de crème au parmesan, laissées telles quelles.
4. **28 fiches à 1 000 g par défaut et 33 fiches sans ingrédient** — 23/12. *Jamais commencé* (rien rempli, volontairement) : à peser ou à compléter par la cuisine.
5. **Allergènes : même règle « à vérifier » partout** — 23/12. *Fait en partie* : la Carte et la fiche sont corrigées ; les PDF, l'ancien onglet catalogue salle, le quiz et l'écran `/prep` utilisent encore l'ancien calcul. Indice : liste « ce qui reste » du 23/12.
6. **Pouvoir enregistrer « aucun allergène, vérifié » sur un produit** — 23/12. *Proposé, jamais tranché* : sans cela un produit brut (ail, etc.) reste « à compléter » pour toujours. Indice : aucune colonne de ce type dans le code ni les migrations.
7. **Valider les allergènes d'environ 190 produits** à partir du tableau fourni — 23/12. *En attente du gérant* (il le fait lui-même).
8. **Étiqueter « fruits à coque » sur les produits à base de noix non étiquetés** — 13/12. *Proposé, jamais tranché*.
9. **Noms d'ingrédients lisibles** (un « nom d'affichage » sur la fiche produit, pour les fiches imprimées et le volet) — 26/11 et 13/12. *Proposé, jamais tranché* (question posée deux fois, sans réponse). Indice : pas de champ de ce type sur les produits.
10. **Ingrédients regroupés par phase sur la fiche imprimée** (pesto, base…) — 25/11. *Jamais commencé* : les lignes d'ingrédients ne portent pas de phase ; seul le regroupement avant/après cuisson existe.
11. **« Quantités pour une portion » sur les préparations** — 13/12. *Proposé, jamais tranché*.
12. **Recettes de la carte d'hiver à recevoir de la cuisine** (4 accompagnements et desserts), étapes manquantes (dont 3 fiches de poulpe), ingrédients pivots à cocher, prix d'un vin de cuisine dans une sauce — 9/12 au 17/12. *En attente du gérant*.
13. **Repasser en brouillon les anciens plats sortis de la carte** (ils restent visibles de la salle et dans le quiz) — 15/12 et 17/12. *Proposé, jamais tranché*.
14. **Relier les nouvelles touches de caisse Popina aux fiches de la carte d'hiver** — 18/12. *Commencé puis laissé* : il fallait d'abord que le gérant clique « Synchroniser Popina » ; pas de retour. S'y ajoutent ses corrections côté Popina (une faute de frappe sur une touche, une touche en double, prix de caisse).
15. **TVA sur la vente au kilo (traiteur Piccola Mia)** — 5/12. *Proposé, jamais tranché* : la ligne de TVA existe à la portion, pas au kilo.
16. **Multiplicateur du prix au kilo : ×3 ou ×3,5** — 29/11. *Jamais tranché* (×3,5 en place par défaut).
17. **Objectifs de food cost fondés sur le réel** (bilan par famille, plancher en plus du plafond) — 25/11. *Proposé, écarté* (« on y va direct ») ; le bilan n'a jamais été fait.
18. **Ancienne fiche imprimable (ancien éditeur, modèle cocktail, fiche salle)** encore à l'ancien modèle et aux anciennes couleurs — 25/11 et 13/12. *Laissé tel quel*, signalé sans suite.
19. **Reclasser les familles de préparations** si d'autres noms sont voulus — 10/12. *Proposé, jamais tranché*.
20. **Deux tuiles par ligne sur tablette en portrait** (Produire) — 13/12. *Proposé, jamais tranché*.
21. **Garder une trace des productions** (qui, quand, combien, pour l'étiquetage et l'hygiène) — 26/11. *Écarté pour l'instant* par le gérant (« pour l'instant on ne garde pas de traces »).
22. **Anciens formulaires de recettes devenus inutiles** à supprimer du code — 23/12. *Jamais commencé* (les écrans sont fermés et redirigés, le code reste).
23. **Écart entre la fiche ouverte et le recalcul** quand une recette utilise un produit de l'autre restaurant — 25/11. *Signalé, non traité* ; en principe sans objet depuis la séparation des produits par restaurant, non revérifié.
24. **Module pâte : suite de la phase 2 (bacs, ordre de sortie, remise en température, essais), phase 3 (prévision) et phase 4 (journal du four)** — novembre. *Fait en partie* : phase 1 et blocs 2.1 à 2.4 en ligne. Indice : `docs/module-pate.md`, rubriques « à venir ».
25. **Pizza « pesto pistache » spéciale** — 15/12. *Écarté pour l'instant* par le gérant.

## 2. Produits et factures

1. **Créer les fiches d'environ 88 produits achetés une ou deux fois chez un grossiste** (Piccola Mia) et dire lesquels garder — 3/12. *En attente du gérant*.
2. **Réactiver ou non une trentaine de produits désactivés à Piccola Mia** (dont un fromage frais encore acheté en novembre) — 3/12. *En attente du gérant*.
3. **Renommer en clair les fiches du grossiste** (ou apprendre les abréviations à la recherche) — 3/12. *Proposé, jamais tranché*.
4. **Rayon du grossiste modifiable à la main sur la fiche** — 5/12. *Proposé, jamais tranché* : le rayon est déduit d'un relevé, pas enregistré.
5. **Ordre réel des rayons du magasin** — 5/12. *En attente du gérant* (il devait faire un tour sur place).
6. **Remplir le rayon automatiquement pour les nouveaux produits** d'après les factures — 5/12. *Jamais commencé*.
7. **TVA d'achat par catégorie dans les tableaux de ventes** — 5/12. *Proposé, jamais tranché*.
8. **Valider une par une aussi les hausses et les petites baisses de prix** — 9/12. *Proposé, jamais tranché* (seules les baisses de plus de 20 % attendent une validation).
9. **Créer les rayons dans Kezia, puis comparer achats et ventes par rayon** — 7/12. *En attente du gérant* pour la création ; la comparaison n'est *jamais commencée*.
10. **Réactiver des produits désactivés chez un fournisseur de boissons** (11 produits) — 30/11. *En attente du gérant*.
11. **Dix vins sans produit dans la Base produits** (à créer ou réactiver) — 21/12. *En attente du gérant* ; un prosecco attend sa prochaine facture.
12. **Cotisations et frais de livraison absents du prix à la ligne** (factures de boissons) — 21/12. *Signalé, non tranché*.
13. **Prix suspects sur des thés** à corriger à la main — novembre. *En attente du gérant*.
14. **Prix d'achat manquants à saisir dans la Base produits** — novembre. *En attente du gérant*. Rappel de l'audit du 29/09 : 89 fiches « à contrôler » et 29 fiches validées sans prix (chiffres non revérifiés).
15. **Brancher un fournisseur de produits d'entretien dans l'appli** (commande simplifiée ou non) — novembre. *Jamais tranché*. Indice : seule une ligne de migration le rattache à une équipe.
16. **Créer trois nouveaux fournisseurs côté salle** — 17/12. *En attente du gérant* ; un seul a depuis son lecteur de factures.
17. **Nom plus neutre pour un produit commandé chez deux fournisseurs** (un champignon) — 1/12. *Proposé, jamais tranché*.
18. **Enregistrer sur les fiches la TVA et la catégorie comptable du relevé du grossiste** — 5/12. *Fait en partie* : la TVA d'achat est sur les fiches ; la catégorie comptable n'a pas été reprise.
19. **Remplacer un amaretto par un autre dans le tiramisù de Piccola Mia** — 27/11. *Proposé, jamais tranché*.
20. **Quatre factures d'un grossiste absentes de l'appli** (septembre) — audit du 29/09. *Incertain*, voir plus bas.

## 3. Commandes et stock

1. **Inventaire complet pour repartir d'une base juste** — 30/11. *Jamais fait* : le dernier inventaire ne couvrait que la cave et le bar, le stock de la cuisine part de zéro au 25/11. Tant que ce n'est pas fait, le stock affiché n'est pas fiable.
2. **Commande livrée en deux fois avec deux factures** : la seconde est comptée en plus — 30/11. *Signalé, non traité*.
3. **Bouteilles peut-être comptées deux fois** (inventaire puis facture) — 1/12. *En attente du gérant* (pointer la commande).
4. **Les responsables voient-ils toutes les commandes ou seulement celles de leur équipe ?** — 16/12. *Jamais tranché*.
5. **Étendre le filtre par équipe au bouton « + Commander » et aux litiges** — 17/12. *Proposé, jamais tranché* (fait pour la réception seulement).
6. **Relire les factures de la nouvelle carte pour ajuster les bons de commande** (et les prix de 3 nouveaux légumes) — 15/12. *En attente du gérant* (il devait envoyer les factures).
7. **Piccola Mia commande-t-elle une mozzarella chez le crémier ?** — 22/12. *Question posée, sans réponse*.
8. **Tailles de carton manquantes sur le bon du crémier** — novembre. *En attente du gérant*.
9. **Un café soluble à ajouter à la liste de commande du grossiste pour Piccola Mia** — 1/12. *Proposé, jamais tranché*.
10. **Commandes en brouillon qui contiennent un produit désactivé** : la ligne reste — 17/12. *Signalé, non traité*.
11. **Stock théorique fiable à partir des ventes** (déduction à la portion, conversions en pièces) — 30/11. *Fait en partie* : en ligne, mais jamais contrôlé sur un inventaire complet.
12. **Découper l'écran de commande** (plus de 3 000 lignes) et supprimer les requêtes en boucle — audit d'août. *Jamais commencé*.

## 4. Réservations et clients

Aucune demande inachevée relevée dans cette transcription : le cahier de réservations a été construit dans d'autres discussions. Ce que le dépôt montre :

1. **Réservation en ligne** : prête, mais fermée tant que le réglage n'est pas activé, et sans l'adresse du site configurée il n'y a ni lien de suivi ni rappel. *État réel à vérifier* (voir « Incertain »).
2. **Programme de fidélité de Piccola Mia** — 27/11. *Commencé puis laissé* : la branche `fidelite-clients` (lecture seule) n'est pas fusionnée.
3. **Durcir la fidélité** (durée de session, limite des inscriptions) — 22/12. *Proposé, jamais tranché*.
4. **Taux de remplissage** d'après les capacités données le 5/12 (salle, pergolas, terrasse) — *Incertain* : un calcul existe dans l'analyse des couverts et dans les réglages des réservations, je n'ai pas vérifié qu'il répond à la demande.

## 5. Planning, équipe et paie

Chantier « remplacer Combo avant fin mars 2027 ». Beaucoup est en ligne ; voici ce qui manque.

0. **Un seul bouton de vue, comme dans Combo : Jour, Semaine, Mois, Étiquettes** — 25/12 (quatre captures de Combo). *Fait et en ligne le 25/12* : le bouton existe à toutes les tailles, la vue Étiquettes est créée (midi puis soir, d'après l'heure de début) et ses cartes se glissent, le Mois est une vue du planning. Glisser dans la vue Mois : en ligne le 25/12. *Recherche d'une personne dans les quatre vues : faite le 25/12, sur la branche `claude/confident-bell-qt829k`.* Reste : cadenas, et les essais de gestes devant Combo. État d'avant, pour mémoire : Dans Combo on clique sur ce bouton, la vue change, et on modifie le planning en glissant les plages horaires dans la vue. État de l'appli, vérifié dans le code le 25/12 :
   - pas de bouton de vue sur ordinateur : la grille Semaine est toujours affichée, la frise du jour est dessous, le Mois est une autre page ;
   - aucune vue par étiquette, donc pas de barre « heure de coupure » entre midi et soir ;
   - pas de cadenas sur les jours verrouillés dans la vue Mois, pas de recherche d'un collaborateur, pas de compteur d'alertes par jour ;
   - le type « Repos hebdomadaire » n'existe pas dans les absences, et une demi-journée d'absence ne se saisit pas ;
   - on ne change les horaires en glissant que dans la frise du jour, sur ordinateur.
   Avant de construire : attendre le rapport de l'audit de Combo (`docs/briefs/BRIEF-AUDIT-COMBO.md`, partie A).

1. **Verrouiller les périodes de paie** — 23/12. *Jamais commencé* : demande une nouvelle table, donc un accord explicite. Indice : rien dans le code.
2. **Repos compensateur** — 18/12 au 23/12. *Fait en partie* : le compteur est en ligne ; il manque le premier solde de départ réel et la comparaison avec Combo. *En attente du gérant*.
3. **Fichier SILAE de Piccola Mia** — 23/12. *Fait en partie* : Combo écrit des libellés, l'appli des codes ; à trancher avec le cabinet. Le code des heures à 25 % n'est pas confirmé.
4. **Codes SILAE des motifs d'absence** (école, maladie…) — 18/12. *En attente du gérant* : seul le congé payé a un code ; les autres restent hors fichier.
5. **Majorations de nuit et « coupure » dans l'export de Piccola Mia** — 23/12. *Jamais commencé*.
6. **Comparer un mois entier d'export (SILAE et comptable) avec Combo** — 20/12. *En attente du gérant* (mettre à jour depuis Combo puis comparer).
7. **Ligne « Entrée / Sortie » de l'export** — 19/12. *Jamais commencé*.
8. **Soldes de congés payés à caler sur un bulletin** — 18/12. *En attente du gérant* : ce sont des estimations tant que ce n'est pas fait.
9. **Soldes de RTT et de jours fériés** — 20/12. *Jamais commencé* (le mot apparaît dans des écrans, pas de compteur).
10. **Rôle « comptable »** pour la personne du cabinet, et savoir si elle doit voir les salaires — 20/12. *Jamais commencé*. Indice : aucun rôle de ce nom dans le code.
11. **Génération et archivage des contrats** — 20/12. *Jamais commencé*.
12. **Documents RH** (pièces du salarié) — 19/12. *Jamais commencé*.
13. **Signature au pointage** — 19/12. *Jamais commencé*.
14. **Finir les limites par équipe** : boutons du contrôle du jour et des congés encore visibles ; étiquettes, équipes et métiers non protégés en base — 20/12. *Fait en partie*.
15. **Alertes bloquantes vérifiées côté serveur** (aujourd'hui seulement à l'écran) — 20/12. *Jamais commencé*.
16. **Forfait jour** (direction affichée avec un écart d'heures) — 18/12. *Incertain* : signalé à traiter, je n'ai pas trouvé de confirmation que c'est réglé.
17. **Pointage des pauses** — 18/12. *Jamais commencé*.
18. **Créer un service pour plusieurs personnes à la fois, et « prévenir la personne »**, comme dans Combo — 18/12. *Fait en partie* : la répétition sur plusieurs jours existe ; le reste n'est pas confirmé.
19. **Shifts favoris « par catégorie »** — 18/12. *Fait en partie* : favoris par équipe, par étiquette et semaines favorites en ligne ; le sens de « par catégorie » n'a jamais été précisé.
20. **Suivi à deux restaurants et comparaison paie / contrats** (prévu fin janvier) — 20/12. *Jamais commencé*.
21. **Piccola Mia : recopier une semaine de Combo, comparer, étiquettes** — 18/12 au 22/12. *Jamais fait*.
22. **Motif « repos hebdomadaire »** — 22/12. *Jamais commencé*.
23. **Refonte visuelle du planning** — 18/12. *Repoussée par le gérant* (« d'abord que ce soit 100 % fonctionnel »).
24. **Messagerie interne** (celle de Combo est-elle utilisée au quotidien ?) — 17/12. *Question posée trois fois, sans réponse*. L'ancienne page de messagerie a été supprimée en septembre.
25. **Réglages et fiches à compléter par le gérant** : position de chaque restaurant pour le pointage au téléphone, vrais horaires de service, jours de fermeture de Piccola Mia, numéro d'entreprise et code d'activité de Piccola Mia, matricules de quatre salariés, contrats manquants, trois salariés sans compte, dates de visite médicale — 18/12 au 22/12. *En attente du gérant*.
26. **Qui valide les services : la direction seule ou aussi les chefs d'équipe ?** — 18/12. *Jamais tranché*.
27. **Prévenir trois responsables de leur limite d'équipe** — 20/12. *En attente du gérant*.
28. **Fiche d'un salarié restée à moitié supprimée** (contrat, absences et services effacés, fiche restante) — 9/12. *Jamais tranché* : supprimer ou non.
29. **Numéros de sécurité sociale et coordonnées bancaires gardés dans les fiches** (l'audit Combo conseillait de ne pas les stocker) — 18/12. *Signalé, non tranché*.
30. **Détail du traitement des absences en double de Noël** jamais expliqué au gérant (copie gardée dans une table d'archive) — 23/12. *À dire*.
31. **CLAUDE.md annonce encore 10/20/50 % pour Piccola Mia** alors que le calcul est passé à 25/50 % — 23/12. *À corriger* dans la passation.
32. **Envoi du chiffre d'affaires vers Combo** — septembre. *Commencé puis laissé* : branche `wip/combo-ca-popina` non fusionnée (évitait un doublon avec une tâche programmée). Sans objet si Combo est coupé.
33. **Ancien module RH de mars** — branche `claude/hr-module-planning-JWYSf` (25 commits) non fusionnée. *Abandonné de fait*, remplacé par le chantier de décembre.

## 6. Pilotage et finances

1. **Ventes Kezia de Piccola Mia qui n'arrivent plus dans l'appli depuis le 21/11** — 16/12 et 17/12. *Commencé puis laissé* : dossier partagé, mais l'import reste vide ; il reste deux réglages à vérifier chez l'hébergeur (clé Google et identifiant du dossier), que seul le gérant peut voir. C'est ce qui vide le chiffre d'affaires de Piccola Mia sur la vue d'ensemble.
2. **Export Kezia des produits par heure** (et relecture de l'historique sur place / à emporter) — novembre. *En attente du gérant*.
3. **Afficher « ventes non reçues » plutôt que 0 € sur la vue d'ensemble** — 17/12. *Proposé, jamais tranché*. Indice : absent du code.
4. **Vrais montants du loyer, de la direction et des emprunts par restaurant** (pour les trois seuils de la page Objectifs) — 6/12. *En attente du gérant*.
5. **Seuil de rentabilité de Piccola Mia** — 6/12. *Jamais commencé* (fait pour Bello Mio seulement). Repères du comptable pour Piccola Mia : *en attente*.
6. **Saisie en TTC dans Objectifs › Réglages** — 9/12. *Proposé, jamais tranché* (fait sur la page Charges).
7. **Matrice des plats séparée cuisine / bar** — 8/12. *Jamais commencé*.
8. **Simulateur : scénarios « ouvrir un service », « recruter », « chiffrer une prestation »** — 8/12. *Fait en partie* : le simulateur a été simplifié ; je n'ai pas vérifié que les trois scénarios existent (voir « Incertain »).
9. **Vente en direct (chiffre du jour en cours)** — novembre. *Abandonné* : Popina ne donne les tickets qu'après la clôture ; la réponse de leur support n'est jamais revenue.
10. **Modes de paiement : chèque et coupon dans le tiroir ou dans l'enveloppe banque ?** — 1/12. *Jamais tranché*.
11. **Pourboires passés par cagnotte ou chèque** : faut-il les compter ? — 1/12. *Jamais tranché*.
12. **Écart de 15 € sur une carte entre ventes et clôtures de novembre** — 1/12. *Proposé, non suivi*.
13. **Déconnexion de l'appli après une impression sur l'imprimante à tickets** — 1/12. *Incertain* : corrigé « en principe », jamais confirmé.
14. **Deux clôtures de novembre restées « en cours »** — 1/12. *Signalé, non suivi*.
15. **Paie d'octobre à 38 % du chiffre d'affaires** à regarder — 20/12. *En attente du gérant*.
16. **Coût réel de l'équipe** : il reste une part d'estimation (taux de cotisations unique, primes et heures majorées absentes) — 20/12. *Fait en partie*.
17. **CA par heure travaillée** — 5/12. *Fait en partie* : un objectif de productivité existe ; l'écran « CA par personne » n'a pas été vérifié.
18. **Remplacer Pennylane par un module maison** (pointage bancaire) — 1/12. *Idée écartée pour l'instant* : Pennylane reste ; vérifier d'abord avec le comptable ce qu'il utilise.
19. **Créer sa propre caisse, comme Popina** — 1/12. *Idée évoquée, sans suite*.
20. **Découper la grosse page des ventes** — audit d'août. *Sans objet en partie* (page refondue le 29/10) ; non revérifié.
21. **Automate des factures (Drive) : attendre la facture électronique avant l'envoi à Pennylane** — 1/12. *Commencé puis laissé* : branche `claude/blissful-dirac-4oenie` non fusionnée (autre discussion).

## 7. Cave et quiz

1. **Neuf vins encore à l'ancien tarif dans la Cave** — 17/12. *En attente du gérant* (tour Popina prévu, sans retour).
2. **Un vin de la carte sans fiche dans la Cave** — 17/12. *Jamais créé*.
3. **Écran de réglage de la grille de tarifs des vins** — 8/12. *Jamais commencé* : la grille est codée avec ses valeurs par défaut. Indice : rien dans le code pour la régler.
4. **Relier 7 vins à un produit et saisir les offres de 6 autres** — 26/11 et 9/12. *En attente* de leur première facture.
5. **Écarts sur des fiches de vin** (millésimes, degrés) et **profil de goût / argumentaire de 10 nouveaux vins** — novembre. *En attente du gérant*.
6. **Fiche salle des accords, à imprimer en A5** — 21/12. *Abandonnée* : demandée en A5, puis non mise en ligne parce que la version papier était déjà imprimée. La branche `claude/accords-cave-inverno27` garde la version A4 ; le reste de cette branche est en ligne.
7. **Remplacement automatique d'un vin en rupture par un autre** — 21/12. *Refusé par le gérant* pour un cas précis (« à la voix en attendant ») ; l'outil existe.
8. **Remettre les accords de deux desserts retirés par erreur** — 17/12. *Commencé puis laissé* : l'écriture a été refusée à la validation ; ces desserts ont depuis disparu de la caisse. À refaire seulement si demandé.
9. **Garder ou non les anciens accords de la burrata et des planches** — 17/12. *Jamais tranché*.
10. **Récompense de fin de mois du quiz** — novembre. *Fait en partie* : le quiz de la semaine et le classement du mois existent ; la récompense elle-même n'est pas gérée par l'appli (peut-être voulu).
11. **Petit bac (jeu pour l'équipe)** — septembre. *Commencé puis laissé* : branche `claude/petit-bac-letter-emulator-b1u05o` non fusionnée.
12. **Fiche salle pour les serveurs en PDF** — juin. *Abandonné de fait* : branche `feat/fiche-salle-pdf` non fusionnée, remplacée par la Carte de la salle.

## 8. Événementiel

1. **Règles d'accès aux événements, devis et factures** à resserrer — 22/12. *Jamais commencé* (fait partie du lot de sécurité « important »).
2. **Ouvrir un vrai document d'événement en production après la fermeture des accès publics** — 22/12. *Jamais vérifié*.
3. **Simulateur « chiffrer une prestation »** — 8/12. *Incertain*, voir Pilotage n° 8.

Rien d'autre sur l'événementiel dans cette transcription : voir « Incertain ».

## 9. Socle et sécurité

1. **Lot de sécurité « important »** — 22/12. *Jamais commencé, en attente d'accord* : écriture ouverte à tout compte connecté sur certaines tables, 27 routes sans contrôle de rôle, contrôle par restaurant dans les fonctions de ventes, mot de passe d'un portail fournisseur gardé en clair, protection « mots de passe compromis » désactivée.
2. **Quatre dossiers de fichiers encore publics** (photos de pizzas, de recettes, d'ingrédients) — 23/12. *Signalé, jamais tranché*.
3. **Historique des migrations décalé entre la base et le dépôt** — 23/12. *Laissé tel quel volontairement* (ni « db push » ni réparation). À traiter un jour, avec accord.
4. **Montée vers Next 16** — novembre. *Commencé puis laissé* : branche `chore/next-16-upgrade` (5 commits) non fusionnée ; l'appli tourne en Next 15, avec des failles connues corrigées en 16. CLAUDE.md annonce à tort Next 16.
5. **Outils Supabase et Playwright pour les sessions** — 21/12. *En attente d'accord* : branche `claude/outils-supabase-playwright` non fusionnée.
6. **Erreurs de production relevées** : délai dépassé sur « mon tableau » et sur l'import automatique des factures, clé des notifications à vérifier chez l'hébergeur — 22/12. *Jamais traité*.
7. **16 pages sans message d'erreur quand le serveur répond vide** — 22/12. *Jamais commencé*.
8. **Sessions d'équipe valables près de 3 ans** et sessions expirées à purger — 21/12. *Proposé, jamais tranché*.
9. **Aperçus avec le compte tablette** (menu réduit) à chaque changement — 13/12. *Promis, jamais fait* : rappelé dans chaque bilan depuis.
10. **Vérifier qu'une sauvegarde récente de la base existe** — 22/12. *Réglé* (précision de Paul à la passation) : les sauvegardes existent et la restauration a été testée le 23/12/2026. Commande sur le Mac de Paul : `bash ~/sauvegarde-supabase/2-sauvegarder.sh`.
11. **Découper les très grosses pages** (fiche employé, congés, onglet catalogue) — audit d'août et de septembre. *Jamais commencé*.
12. **Règles d'accès redondantes et vues à repasser en mode « appelant »** — audit de septembre. *Fait en partie* le 22 et 23/12 ; le reste n'a pas été recompté.
13. **Deux migrations présentes en base sans fichier dans le dépôt** (destination des produits) — audit du 29/09. *Incertain*, non revérifié.
14. **Double authentification** — 17/12 (plan du planning). *Jamais commencé*. Indice : rien dans le code.
15. **Journal de conformité** — 17/12. *Fait en partie* : un journal d'activité du planning existe ; pas de journal de conformité à part.
16. **Module d'hygiène (HACCP)** — annoncé « après Combo » le 1/12. *Commencé puis laissé* : un portage de juin est dans le code (`/haccp`), retiré du menu des équipiers ; « décision produit en attente » d'après l'audit.

## 10. Autres

1. **Textes du menu de la carte d'hiver** (titres mi-français mi-italiens, descriptions) — 10/12 et 15/12. *Proposé, jamais tranché* : refaire les intitulés sur les fiches actuelles.
2. **Mise en veille de la tablette au bout de 30 secondes** — novembre. *Incertain* : dans le résumé d'avant le 25/11, sans trace de la suite.
3. **Problème d'affichage sur le téléphone Android d'un salarié** (pas sur iPhone) — novembre. *Incertain*, même raison.
4. **Routines Claude désactivées par le gérant** : ne pas les réactiver sans demander — règle en vigueur, à reporter dans la passation.

---

## Vérifications que le gérant devait faire et dont on n'a pas le retour

Presque tout ce qui a été mis en ligne depuis le 25/11 l'a été avec la mention « pas vérifié depuis ton compte ». Les plus importantes :

- **Notifications sur un vrai téléphone** (il faut une deuxième personne) — reporté « à demain » le 22/12.
- **Pointage en conditions réelles** : badgeuse sur la tablette avec le code, pointage au téléphone avec contrôle de position.
- **Premier échange de services** entre deux vrais comptes.
- **Glisser-déposer du planning à la souris**, dépôt d'un favori, frise du jour au doigt sur un écran tactile, publication sur plusieurs semaines, dépublication par un responsable non administrateur.
- **Volet « Nouveau shift » et bouton « + » sur iPhone** ; bulle d'alerte qui frôle le bouton « + ».
- **Écran Pourboires** après le déplacement de son calcul, et pourboires de décembre.
- **Export comptable** : générer le vrai fichier et comparer la feuille « Pourboires » (Bello Mio en novembre, Piccola Mia du 1er au 11 décembre).
- **Comparaison avec Combo** : résultat de la fenêtre « Comparer avec Combo » jamais communiqué ; comparaison du mois de décembre après « Mettre à jour depuis Combo » ; recopie de la semaine du 30/11.
- **Conseil d'effectif** : il n'a jamais lu la vraie caisse ; juger si les conseils sont réalistes.
- **Vue annuelle des congés** autour de Noël.
- **Premier « Recalculer les coûts » depuis la protection des poids** : l'aperçu doit montrer des poids identiques avant et après.
- **Carte et fiches avec les allergènes « à vérifier »** sur un vrai compte.
- **Accès après les corrections de sécurité** avec de vrais comptes équipier, responsable et tablette.
- **Synchronisation Popina** après la carte d'hiver.
- **Récap du mois** : téléchargement du PDF A4 depuis la tablette, bouton sur la tablette, nouvelle impression sur l'imprimante à tickets après les retouches.
- **Import d'une facture d'un nouveau fournisseur de boissons** depuis son compte, et prix d'une boisson à vérifier.
- **Fusion de doublons** : la nouvelle page (prix et dates) n'a jamais été essayée en vrai par l'assistant.
- **Refus de désactiver un produit encore utilisé dans une fiche** : jamais essayé à l'écran.
- **Fiche imprimable** : polices et rendu depuis une vraie fiche ; affichage des sous-recettes sur la fiche finale.
- **Écrans Produire** sur la vraie tablette de l'épicerie.
- **Pages de rentabilité, Charges, Objectifs (trois seuils), simulateur** avec les vrais chiffres ; classement des plats sur téléphone.
- **Rattrapage du stock par les factures** : le contrôle programmé après la correction du 1/12 n'a pas été refait.
- **Changements d'adresse des deux comptes tablette** : reconnexion avec la nouvelle adresse à la prochaine déconnexion.
- **Cinq anciens liens de fiches du catalogue** : coupés d'après le dernier contrôle, à confirmer dans la durée.

## Incertain

- **Avant le 25/11/2026** : la transcription ne contient qu'un résumé. Des demandes plus anciennes restées sans suite peuvent manquer ici. Seuls `AUDIT.md`, les branches et l'historique git en témoignent.
- **Réservations, fidélité, événementiel** : construits dans d'autres discussions (des envois sur les réservations sont arrivés sur la branche principale le 23/12 par une autre session). Je n'ai pas leurs listes de « reste à faire ». À compléter par ces discussions.
- **Réservation en ligne** : je ne sais pas si elle est ouverte au public, ni si l'adresse du site est configurée chez l'hébergeur.
- **Ventes Kezia** : vérifié dans la base le 23/12, en lecture seule : le dernier jour de ventes de Piccola Mia est toujours le 21/11/2026. L'import n'a pas repris.
- **Simulateur** : les trois scénarios demandés existent-ils vraiment ? Non vérifié écran par écran.
- **Forfait jour**, **création d'un service pour plusieurs personnes**, **« prévenir la personne »** : état exact non confirmé dans le code.
- **Factures du grossiste manquantes de septembre**, **89 fiches « à contrôler »**, **migrations sans fichier** : constats de l'audit du 29/09, non recomptés (il aurait fallu lire la base).
- **Module d'hygiène** : présent dans le code, mais je ne sais pas s'il est utilisé ni ce que le gérant a décidé.
- **Sens de deux phrases du gérant jamais éclaircies** : « shifts favoris par catégorie » et un mot mal dicté à propos des fiches d'établissement (peut-être le numéro d'entreprise).
- **Branche `claude/pesee-cuisson`** : je la tiens pour dépassée (remplacée par la pesée facultative en ligne), mais elle contient peut-être des éléments non repris (liste « à peser »), volontairement écartés le 23/12.
- **Déconnexion après impression de ticket**, **mise en veille de la tablette**, **affichage sur Android** : pas de retour du gérant.
