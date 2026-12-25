# Second audit de Combo : réglages et vues du planning

Relevé du 25/12/2026, commencé à 12 h 39, repris après 12 h 50. Compte utilisé : celui d'un des deux gérants (rôle Propriétaire ou Admin, à confirmer). Au départ : Bello Mio, vue Étiquettes, semaine du 21 au 27 décembre 2026.

> **Incident.** Un clic mal placé dans le menu « Outils » de Piccola Mia a lancé « Feuilles de présence mensuelles ». Le fichier a été téléchargé sur le Mac. Il n'a pas été ouvert. Aucun réglage ni service n'a été enregistré. L'audit a été arrêté, signalé au gérant, puis repris avec son accord.

Règles du rapport : aucun nom, aucun montant. « déduit » signifie que j'ai conclu à partir de l'écran sans que Combo l'écrive. Les pages d'aide utilisées sont listées à la fin.

## A30, question principale

**C'est la vue Jour.** Sur les services non publiés de Piccola Mia (29 décembre), chaque barre a une poignée d'étirement sur son bord gauche et une sur son bord droit. Je n'ai trouvé aucune poignée de ce type dans les vues Semaine et Étiquettes. La vue Mois n'a pas été contrôlée sur ce point. Je n'ai vu aucun bouton, bascule ou libellé de « mode édition » : la vue Jour sert à la fois à lire et à modifier. Sur la semaine passée de Bello Mio, aucune poignée n'était présente. Le pas en minutes et le geste lui-même restent à voir avec le gérant (A32). Source : déduit de la structure de la page, sans aucun glisser.

## Valeurs à confirmer (S1 à S16)

| n° | réponse | partie |
|---|---|---|
| S1 | Bello Mio confirmé (HCR, IDCC 1979) ; Piccola Mia : restauration rapide, IDCC 1501. | B |
| S2 | Bello Mio confirmé (6 jours ouvrables, 2,5 j par mois, 1er juin au 31 mai) ; **Piccola Mia : 6 jours ouvrables, 2,5 j par mois, mais période du 15 avril au 14 avril**. | G |
| S3 | Confirmé pour les deux : aucune période. | H |
| S4 | Confirmé pour les deux : 16:00, un seul réglage pour tout le compte. | B |
| S5 | Bello Mio : 2,5 jours vu sur la grille ; Piccola Mia : 2 jours pour l'équipe Shop. C'est un type d'absence posé sur le planning, aucun réglage trouvé. | A |
| S6 | **Bello Mio : activée, 30 min, pour les services de 3 h et plus** ; Piccola Mia confirmé (non activée). | D |
| S7 | Confirmé pour les deux. | D |
| S8 | Bello Mio confirmé ; **Piccola Mia : 10 h par jour (pas 11) et 8 jours d'affilée (pas 6)**, le reste identique. Pas d'alerte de délai de prévenance. | E |
| S9 | À corriger : cinq rôles actifs, il manquait **Admin**. Publier malgré une alerte bloquante : Directeur oui, Manager non, confirmé. | J |
| S10 | Bello Mio confirmé pour 10, 20, 50 % ; Piccola Mia : 25 et 50 %. Heures complémentaires 10 et 25 % pour les deux. Bases mensuelles : non revues. | H |
| S11 | Confirmé pour les deux : champ vide, donc 218 jours par défaut. | H |
| S12 | À corriger : la frise commence à 0 h et défile vers la droite. À l'écran je voyais de 0 h à 22 h 30 environ. | A |
| S13 | Valeur réglée : 5 min (maximum 20). **Un seul identifiant de pointeuse**, « Bello mio - Piccola mia », relié à Salle et Cuisine de Bello Mio. Photos supprimées après 30 jours : confirmé, photo désactivée. | F |
| S14 | À compléter : dix entrées quand une seule équipe est affichée, trois pour Bello Mio avec ses deux équipes (voir A12). | A |
| S15 | Confirmé : 10 en Cuisine, 11 en Salle, 25 emplois. Piccola Mia : 8 étiquettes. Listes complètes en C2 et C3. | C |
| S16 | À corriger : 11 domaines, le onzième est « Combo AI ». | J |

## B. Paramètres de l'établissement

| n° | paramètre | chemin dans Combo | niveau | valeur Bello Mio | valeur Piccola Mia | autres valeurs possibles | remarque | source |
|---|---|---|---|---|---|---|---|---|
| B1 | « Règles de la convention collective » | Configuration > Convention collective | établissement | 11 h par jour ; 6 h sans pause ; 11 h de repos ; 6 jours d'affilée ; 48 h ; HS 10, 20, 50 % | 10 h par jour ; 6 h sans pause ; 11 h de repos ; 8 jours d'affilée ; 48 h ; HS 25, 50 % ; nuit 0h à 2h 10 %, 2h à 6h 30 % | règles affichées en texte, non modifiables ici | DIFFÉRENCE. Combo précise que la convention comporte d'autres règles non programmées. Une rubrique « Jours fériés » existe, sans détail lisible. | vu |
| B2 | jours et horaires d'ouverture, fermetures |  |  | non trouvé | non trouvé |  | Peut se trouver derrière « Modifier l'établissement », non ouvert (risque). | vu |
| B3 | « Fuseau horaire » | Configuration > Informations sur le compte | compte | Europe - Paris | Europe - Paris |  | Jour de début de semaine et heure de changement de journée : non trouvé. Les grilles commencent le lundi. | vu |
| B4 | « Les shifts du soir commencent à » | Configuration > Préférences | compte | 16:00 | 16:00 | de 00:00 à 23:00, heure par heure | Sert à couper la vue Étiquettes en deux (« 16h : heure de coupure »). Autres usages : non trouvé. | vu |
| B5 | exercice ou période annuelle |  |  | non trouvé | non trouvé |  | Les seules périodes vues sont les congés (S2) et la modulation (H8). | vu |
| B6 | « Coût des shifts / ventes » et « Productivité » | Configuration > Établissements et plannings > (établissement) > Planification > Objectifs | établissement | rempli | rempli | 0 à 100 % pour le coût | DIFFÉRENCE sur l'objectif de coût. | vu |
| B6 bis | « Objectif de productivité global » | Configuration > Productivité | compte | rempli | rempli |  | Objectif hebdomadaire commun, différent des objectifs par établissement. | vu |
| B7 | « Taux moyen de cotisations patronales à appliquer pour les estimations de coûts » | Configuration > Analyse du planning | compte | rempli | rempli |  | Taux horaire moyen : non trouvé. | vu |
| B7 bis | « Ajouter 10% au titre des congés payés au taux horaire » | Configuration > Analyse du planning | compte | coché | coché |  | Majore de 10 % le coût horaire dans l'analyse. | vu |
| B8 | « Exprimer les devises en » | Configuration > Préférences | compte | Euro | Euro | liste de devises |  | vu |
| B8 bis | « Code APE », « Numéro de SIRET », « Médecine du travail », « Adresse » | Configuration > Établissements et plannings > (établissement) > Règles sociales > Description sociale | établissement | rempli | rempli |  |  | vu |
| B8 ter | « Donner la possibilité de faire la DPAE sur le profil des collaborateurs » | Configuration > Préférences | compte | activé | activé |  |  | vu |
| B9 | « Informations sur le compte » | Configuration > Informations sur le compte | compte | nom, adresse, code postal, ville, pays, fuseau horaire : remplis | nom, adresse, code postal, ville, pays, fuseau horaire : remplis |  |  | vu |
| B9 bis | « Politiques de RTT » | Configuration > Politiques de RTT | compte | aucune politique | aucune politique |  | Colonnes : Politique de RTT, Statut, Jours acquis, Période, Assignation. Renouvellement annuel automatique. | vu |
| B9 ter | « Modèles de documents » | Configuration > Modèles de documents | compte | 10 modèles (CDI, CDD, saisonnier, mineur, extra, avenants) | 10 modèles (CDI, CDD, saisonnier, mineur, extra, avenants) |  | Deux onglets : Modèles de document, Variables par établissement. Variables de publipostage. | vu |
| B9 quater | « RGPD » | Configuration > RGPD | compte | contrat de sous-traitance en texte | contrat de sous-traitance en texte |  | Aucun réglage en haut de page ; bas de page non parcouru. | vu |
| B10 | « Intégration » | Configuration > Intégration > Marketplace | compte | Silae (logiciel de paie) : Connecté. Lightspeed K (caisse) : Déconnecté | Silae (logiciel de paie) : Connecté. Lightspeed K (caisse) : Déconnecté | environ 3 pages de connecteurs | « Silae, synchronisation des données » n'est pas connecté : l'échange passe par fichier. Onglet « Accès API » : non ouvert (risque), il peut afficher une clé. Météo : non trouvé. | vu |
| B11 | « Préférences » | Configuration > Préférences | compte | Un repas par shift : non. Pauses rémunérées : non. Soir à 16:00. Euro. Prévenance congés 30 jours. DPAE : oui. Modèles de documents : oui. Messagerie instantanée : oui | Un repas par shift : non. Pauses rémunérées : non. Soir à 16:00. Euro. Prévenance congés 30 jours. DPAE : oui. Modèles de documents : oui. Messagerie instantanée : oui |  | Liste complète de la page. | vu |

## E. Alertes et règles légales

Page : Configuration > Établissements et plannings > (établissement) > Planification > « Alertes bloquantes ». La page ne propose qu'un interrupteur « Bloquer la publication » par alerte. Il n'y a pas d'interrupteur pour désactiver une alerte : elles semblent toujours actives (déduit). **Aucune n'est bloquante, dans aucun des deux établissements.**

| n° | libellé | active (BM / PM) | seuil (BM / PM) | bloque la publication (BM / PM) | valeurs possibles | source |
|---|---|---|---|---|---|---|
| E1 | « Temps de travail maximal sans pause » | oui / oui (déduit) | 6h / 6h | non / non | seuil non modifiable ; blocage oui ou non | vu |
| E1 bis | « Temps de travail quotidien maximal » | oui / oui (déduit) | 11h / **10h** | non / non | seuil non modifiable ; blocage oui ou non | vu |
| E1 ter | « Amplitude horaire quotidienne maximale » | oui / oui (déduit) | 13h / 13h | non / non | seuil non modifiable ; blocage oui ou non | vu |
| E1 quater | « Temps de repos minimum entre deux jours » | oui / oui (déduit) | 11h / 11h | non / non | seuil non modifiable ; blocage oui ou non | vu |
| E1 quinquies | « Temps de travail hebdomadaire maximal » | oui / oui (déduit) | 48h / 48h | non / non | seuil non modifiable ; blocage oui ou non | vu |
| E1 sexies | « Nombre de jours consécutifs travaillés » | oui / oui (déduit) | 6 / **8** | non / non | seuil non modifiable ; blocage oui ou non | vu |
| E2 | « Temps de travail hebdomadaire (temps partiel) » | oui / oui (déduit) | « Dépend du contrat de travail » pour les deux, seuil exact non affiché | non / non | seuil non modifiable ; blocage oui ou non | vu |
| E2 bis | « Conflit d'horaire » | oui / oui (déduit) | « Par exemple, deux shifts sur le même horaire » | non / non | seuil non modifiable ; blocage oui ou non | vu |

| n° | paramètre | chemin dans Combo | niveau | valeur Bello Mio | valeur Piccola Mia | autres valeurs possibles | remarque | source |
|---|---|---|---|---|---|---|---|---|
| E3 | alertes sur repos hebdomadaire, moyenne 12 semaines, coupures, mineurs, nuit, durée minimale, indisponibilité, absence, fin de contrat, titre de séjour, visite médicale | Configuration > Établissements et plannings > (établissement) > Planification | établissement | aucune dans la liste | aucune dans la liste |  | Fins d'essai, titres de séjour et visites médicales donnent un rappel par e-mail (K4), pas une alerte de planning. | vu |
| E4 | seuils selon la convention | Configuration > Convention collective | établissement | 11 h, 6 jours | 10 h, 8 jours |  | DIFFÉRENCE : les seuils suivent la convention choisie. | vu |
| E5 | autres alertes | Configuration > Établissements et plannings > (établissement) > Planification | établissement | aucune | aucune |  | Un lien « Suggérer une alerte » et un bouton de copie vers d'autres établissements. | vu |

## F. Pointage et pointeuse

Tous ces réglages sont communs au compte. **Piccola Mia n'a aucun identifiant de pointeuse** : ses services ne montrent aucun écart de pointage.

| n° | paramètre | chemin dans Combo | niveau | valeur Bello Mio | valeur Piccola Mia | autres valeurs possibles | remarque | source |
|---|---|---|---|---|---|---|---|---|
| F1 | « Pour le pré-calcul des heures réelles, préférer l'heure émargée à l'heure planifiée » | Configuration > Pointeuse > Configuration > Émargements | compte | À l'arrivée : non. Au départ : oui | À l'arrivée : non. Au départ : oui | deux cases séparées | L'arrivée reprend donc l'heure prévue, le départ l'heure pointée (déduit). | vu |
| F2 | « Tolérance sur l'heure d'arrivée (20min max) » | Configuration > Pointeuse > Configuration | compte | 5 min | 5 min | 0 à 20 | Tolérance au départ : non trouvé. | vu |
| F3 | arrivée en avance, départ après l'heure | Configuration > Pointeuse > Configuration | compte | voir remarque | voir remarque |  | Texte affiché : en avance, l'heure prévue est retenue ; en retard, l'heure pointée ; le manager peut corriger. Au départ, l'heure pointée est préférée (F1). | vu |
| F4 | « Autoriser les collaborateurs sans shift planifié à pointer » | Configuration > Pointeuse > Configuration | compte | oui | oui |  | Ce que Combo crée alors : à demander au gérant. | vu |
| F5 | « Arrondir les heures émargées aux 5 minutes les plus proches » | Configuration > Pointeuse > Configuration | compte | oui | oui | oui ou non | Au plus proche, un seul pas proposé. | vu |
| F6 | « Avertir le responsable hiérarchique en cas de retard du collaborateur » | Configuration > Pointeuse > Configuration > Notifications | compte | oui, après 10 min | oui, après 10 min | 0 et plus |  | vu |
| F6 bis | « Exiger un commentaire justificatif » | Configuration > Pointeuse > Configuration > Commentaires | compte | oui | oui |  | En cas d'avance, de retard ou de pointage sans service prévu. | vu |
| F6 ter | « Activer la prise de photo à l'arrivée et au départ » | Configuration > Pointeuse > Configuration > Contrôle par photo | compte | non | non |  | Suppression automatique après 30 jours. | vu |
| F6 quater | « Activer les pauses sur la pointeuse Combo » ; « Autoriser les collaborateurs à renseigner leur(s) repas » | Configuration > Pointeuse > Configuration > Pauses et repas | compte | non ; non | non ; non |  |  | vu |
| F6 quinquies | « Inclure les collaborateurs au forfait jour dans la liste des émargements » | Configuration > Pointeuse > Configuration > Collaborateurs | compte | non | non |  |  | vu |
| F7 | « Activer le pointage géolocalisé sur l'application mobile » | Configuration > Pointeuse > Configuration | compte | oui | oui | tous ou une liste | « Autoriser tous les collaborateurs » : non. Liste des autorisés : aucune sélection visible. Rayon : non trouvé. | vu |
| F8 | pointage oublié |  |  | non trouvé | non trouvé |  | Aucun réglage de clôture automatique. | vu |
| F9 | « Afficher les temps émargés sur les feuilles de présence » | Configuration > Pointeuse > Configuration > Feuilles de présence | compte | oui | oui |  | Feuilles hebdomadaires et mensuelles dans Plannings > Outils. Code personnel : non trouvé. | vu |
| F10 | tablette, mode borne, QR code |  |  | non trouvé | non trouvé |  | Appli prévue pour iOS 15.1 et Android 7.1 ou plus. Le reste : à demander au gérant. | vu |
| F11 | « Saisir ses heures réelles » | Configuration > Rôles et permissions > Employé standard | rôle | non pour l'employé | non pour l'employé | oui ou non | C'est une permission, pas un réglage de pointeuse. | vu |
| F12 | validation des heures | Plannings > Outils > « Valider plusieurs shifts » | équipe | service par service ou en lot | service par service ou en lot |  | Directeur et Manager standard peuvent valider. Rien n'indique que le pointage valide seul. En décembre, les services de Piccola Mia n'ont pas l'aspect validé, contrairement à ceux de Bello Mio (déduit). | vu |

## D. Pauses et repas

| n° | paramètre | chemin dans Combo | niveau | valeur Bello Mio | valeur Piccola Mia | autres valeurs possibles | remarque | source |
|---|---|---|---|---|---|---|---|---|
| D1 | « Appliquer un temps de pause par défaut lors de la création d'un shift » | Configuration > Établissements et plannings > (établissement) > Planification > Pauses | établissement | oui : 30 min, dès 03:00 de service | non | minutes ou pourcentage | DIFFÉRENCE. Aide : la convention prévoit une pause au-delà de 6 h, valeurs modifiables. | vu |
| D2 | « Les pauses sont rémunérées » | Configuration > Préférences | compte | non | non | oui ou non | Rappelé « Non rémunérées » dans le formulaire d'un service. | vu |
| D3 | « Ajouter une pause », « Indiquer des horaires » | formulaire d'un service | service | plusieurs pauses possibles, en durée ou à heure fixe | plusieurs pauses possibles, en durée ou à heure fixe |  | Pause sur la pointeuse : désactivée (F6 quater). | vu |
| D4 | « Type d'indemnisation repas par défaut » | Configuration > Établissements et plannings > (établissement) > Règles sociales > Repas | établissement | AN - Avantage en nature | AN - Avantage en nature | IR, AN, TR, PP |  | vu |
| D5 | « Par défaut comptabiliser un repas par shift » | Configuration > Préférences | compte | non | non | oui ou non | Le formulaire permet plusieurs repas par service. Durée minimale : non trouvé. | vu |
| D6 | valeur de l'avantage en nature |  |  | non trouvé | non trouvé |  |  | vu |

## A. Les vues du planning

| n° | paramètre | chemin dans Combo | niveau | valeur Bello Mio | valeur Piccola Mia | autres valeurs possibles | remarque | source |
|---|---|---|---|---|---|---|---|---|
| A1 | mémoire de la vue | Plannings |  | dans un nouvel onglet : Bello Mio, vue Semaine | dans un nouvel onglet : Bello Mio, vue Semaine |  | Le menu « Plannings » mène toujours à la vue Semaine. L'établissement choisi dans un onglet n'a pas été repris dans l'autre. | vu |
| A2 | flèches | Plannings |  | Jour : un jour ; double flèche : une semaine, au lundi | Jour : un jour ; double flèche : une semaine, au lundi |  | Semaine et Étiquettes : une semaine. Mois : flèches vues, non cliquées. | vu |
| A3 | bouton « Aujourd'hui » | Plannings |  | non trouvé | non trouvé |  | Jour courant en pastille noire. Clic sur un jour ou « S. 52 » : non essayé. | vu |
| A4 | « Rechercher un collaborateur » | Plannings |  | à demander au gérant | à demander au gérant |  | Présent dans les quatre vues. | vu |
| A5 | sélecteur d'établissement | Plannings |  | un établissement, ou une équipe | un établissement |  | Aucun choix « tous ». Un service fait dans l'autre restaurant apparaît hachuré avec « Bello mio • Cuisine ». | vu |
| A6 | adresse de la page | Plannings |  | /plannings/(day, week, month, labels)?date=AAAA-MM-JJ&location=…&team=… | /plannings/(day, week, month, labels)?date=AAAA-MM-JJ&location=…&team=… |  | L'adresse suffit à rouvrir une vue précise. | vu |
| A7 | enveloppe | Plannings |  | aucune enveloppe vue | aucune enveloppe vue |  | Icônes vues : Analyse, Alertes, Favoris, Affichage, Outils. Sur une semaine non publiée : Planifier (Semaine) et « Publier le planning ». | vu |
| A8 | « Analyse » | Plannings |  | bande sous les dates : ventes, heures travaillées et maximum, productivité, coût des shifts, coût en % des ventes | non ouvert | Budget ou Réel | Relevé en vue Jour. Les ventes se saisissent dans cette bande. Par équipe et brouillons : à demander au gérant. | vu |
| A9 | « Alertes » | Plannings |  | 16 cette semaine : 9 « Temps de repos quotidien », 7 « Amplitude horaire quotidienne maximum », toutes non bloquantes | aucune |  | Compte les alertes de la semaine. Liens « Gérer les alertes » et « voir législation applicable ». Pas de bouton pour ignorer vu. | vu |
| A10 | « Favoris » | Plannings | équipe | bande de services types par équipe | bande de services types par équipe |  | Favoris de services, pas de semaines. Gardent horaires, pause, repas, étiquette. Créés en glissant un service dans la bande ou par « + », appliqués en les glissant sur une case. | lu dans l'aide |
| A11 | « Affichage » | Plannings |  | Alertes : oui. Absences : oui. Dispos : oui. Shifts des autres établissements : oui. Collaborateurs non-planifiés sur la semaine : oui. N'afficher que les extras et intérimaires : non. Toujours afficher la ligne des shifts non assignés : non. Repos compensateur : non. Compteur : Heures réalisées | même état pour les deux blocs revus à l'écran | Compteur : Heures planifiées, réalisées, ou réalisées mensuelles | Mêmes options en Jour et Semaine. Absent de la vue Étiquettes. Par utilisateur : non trouvé. | vu |
| A12 | « Outils » | Plannings |  | Dupliquer la semaine ; Désassigner tous les shifts d'une équipe ; Gérer les étiquettes de shifts | les mêmes, plus : Signer électroniquement (semaine passée) ; Valider plusieurs shifts ; dévalider ; Supprimer plusieurs shifts et absences ; Version PDF heures planifiées ; Version PDF heures réelles ; Feuilles de présence hebdomadaires ; Feuilles de présence mensuelles |  | Menu long quand une seule équipe est affichée (déduit). Le chiffre (18 et 12) est celui de « Valider plusieurs shifts » : les services passés à valider. | vu |
| A13 | « Planifier » | Plannings > Semaine |  | Assigner les shifts non assignés ; Optimiser mon planning | Assigner les shifts non assignés ; Optimiser mon planning |  | « Assigne et réaffecte les shifts assignés pour mieux équilibrer le planning. » Grisé si la semaine est vide ou publiée. | vu |
| A14 | « Publier le planning » | Plannings | équipe | en haut à droite si la semaine n'est pas publiée | en haut à droite si la semaine n'est pas publiée |  | Plusieurs semaines et équipes possibles. Envoi par e-mail, SMS et notification. Case « Envoyer le planning aux salariés ». « Dépublier » se fait par équipe, sur la ligne de l'équipe. | lu dans l'aide |
| A15 | compteurs sous le nom | Plannings |  | contrat, heures réalisées, « Absences réalisées », « Écart » | contrat, heures réalisées, « Absences réalisées », « Écart » |  | Écart = réalisé + absences − contrat, vérifié sur les chiffres. Le deuxième passe du prévu au réel au fil des jours. | déduit |
| A16 | totaux | Plannings > Semaine |  | aucune ligne de total vue | aucune ligne de total vue |  | Seule la bande Analyse donne des totaux. | vu |
| A17 | clic sur un service ou une absence | Plannings |  | panneau à droite | panneau à droite |  | Clic droit : rien ne s'est ouvert dans la page. Au survol, une case à cocher apparaît sur le service, la personne et le jour. | vu |
| A18 | clic sur une case vide | Plannings |  | non essayé (modifierait le planning) | non essayé (modifierait le planning) |  | essai du gérant | dit par le gérant |
| A19 | glisser un service | Plannings > Semaine |  | non essayé (modifierait le planning) | non essayé (modifierait le planning) |  | Déposé à gauche de la case : déplace. À droite : duplique. Ne marche pas dans Firefox. | lu dans l'aide |
| A20 | raccourcis | Plannings |  | copier, couper, coller : Cmd + C, X, V. Supprimer : Cmd + Retour arrière. Valider ou dévalider : Cmd + E. Annuler la sélection : Échap. Semaine précédente ou suivante : Option + flèche | copier, couper, coller : Cmd + C, X, V. Supprimer : Cmd + Retour arrière. Valider ou dévalider : Cmd + E. Annuler la sélection : Échap. Semaine précédente ou suivante : Option + flèche |  | Non essayés. Annulation d'une action : non trouvé. | lu dans l'aide |
| A21 | répétition d'un service | formulaire « Modifier le shift » |  | aucune option | aucune option |  | Champs : collaborateur, jour, étiquette, horaires, pauses, repas, notes, « Prévenir l'utilisateur » (activé). | vu |
| A22 | pastille d'alerte d'un jour | Plannings > Semaine |  | nombre d'alertes de la personne ce jour | nombre d'alertes de la personne ce jour |  | Survol : « Alertes sur la journée » avec le détail. | vu |
| A23 | « Repos hebdomadaire » | Plannings |  | 2,5 jours : samedi, dimanche et lundi matin | 2 jours | demi-journées | Type d'absence de la liste, et favori par défaut : posé à la main (déduit). Compte pour 0 dans les absences. Blocage de la planification : à demander au gérant. | vu |
| A24 | « Jour férié » | Plannings |  | absence d'un jour : contrat ÷ 5 (39 h donnent 7h48) | absence d'un jour : contrat ÷ 5 (39 h donnent 7h48) |  | Durée modifiable. Pose automatique ou non : à demander au gérant. | vu |
| A25 | « Notes et événements » | Plannings | équipe | ligne par équipe en Semaine, Mois et Étiquettes | ligne par équipe en Semaine, Mois et Étiquettes |  | Différence entre note et événement : à demander au gérant. Note d'un service ou d'une absence : visible par les managers, et par tous si le planning est publié. | vu |
| A26 | couverts et pastille noire | Plannings |  | couverts : un repas est saisi. Pastille noire : écart entre réel et prévu | pas de pastille noire |  | Pastille présente avant validation, sur services pointés. | déduit |
| A27 | « Dépublier » | Plannings | équipe | à demander au gérant | à demander au gérant |  | Impossible depuis l'application mobile selon l'aide. | dit par le gérant |
| A28 | services non assignés | Plannings |  | ligne dédiée, masquée si vide | ligne dédiée, masquée si vide |  | Option « Toujours afficher la ligne des shifts non assignés ». | vu |
| A29 | ordre des personnes | Plannings | équipe | bouton « Ordonner les collaborateurs » | bouton « Ordonner les collaborateurs » |  | En Semaine et Mois. En Jour : « Appliquer l'ordre chronologique des shifts sur cette journée ». | vu |
| A30 | modification à la souris | Plannings > Jour |  | voir en tête du rapport | voir en tête du rapport |  |  | déduit |
| A31 | service après minuit | Plannings |  | en Mois : heure de fin suivie de « +1 » | aucun cas |  | Frise à partir de 0 h, défilement par flèches. Réglage de la plage : non trouvé. | vu |
| A32 | glisser dans la frise | Plannings > Jour |  | non essayé (modifierait le planning) | non essayé (modifierait le planning) |  | Poignées sur les deux bords (A30). | dit par le gérant |
| A33 | zone claire de pause | Plannings > Jour |  | visible sur certains services | absente |  | Semble n'apparaître que si la pause a des horaires. Déplacement : essai du gérant. | déduit |
| A34 | « Effectifs par 30mn ou 1h » | Plannings > Jour | équipe | affichage en place : 30mn | affichage en place : 30mn | 30mn ou 1h | Décimale = part de la tranche travaillée (arrivée à 16h45 : 0,50). La pause à heure fixe est déduite, la pause en durée ne l'est pas. Ni total toutes équipes, ni besoin cible. | déduit |
| A35 | pastille à côté du nom | Plannings > Jour |  | titre « Alertes sur la journée », mais la liste couvre plusieurs jours | aucune |  |  | vu |
| A36 | absence partielle et repos | Plannings > Jour |  | barre fine au-dessus des services, de 0 h à midi pour une matinée | barre fine au-dessus des services, de 0 h à midi pour une matinée |  |  | vu |
| A37 | cadenas | Plannings > Mois |  | jours jusqu'au 11 décembre | jours jusqu'au 11 décembre |  | « La période de paie pour ce jour est verrouillée. Vous ne pouvez pas ajouter un nouveau shift ou une absence. » Déverrouillage : Rapports > Paies (I2). | vu |
| A38 | création en vue Mois | Plannings > Mois |  | ajout direct de services possible | ajout direct de services possible |  | Déplacer ou copier : à demander au gérant. | lu dans l'aide |
| A39 | plusieurs services le même jour | Plannings > Mois |  | empilés, heures sur deux lignes, couleur de l'étiquette | empilés, heures sur deux lignes, couleur de l'étiquette |  | Survol : étiquette, date, horaires, durée, pause, repas. Contour sombre : service validé (déduit). « Journée » : forfait jour, sans horaires. | vu |
| A40 | totaux en vue Mois | Plannings > Mois |  | aucun | aucun |  | Clic sur un numéro de semaine : non essayé. | vu |
| A41 | lignes de la vue Étiquettes | Plannings > Étiquettes | équipe | seulement les étiquettes utilisées, par équipe, midi puis soir | seulement les étiquettes utilisées, par équipe, midi puis soir |  | Services sans étiquette : aucun cas vu. | vu |
| A42 | glisser entre étiquettes | Plannings > Étiquettes |  | non essayé (modifierait le planning) | non essayé (modifierait le planning) |  | essai du gérant | dit par le gérant |
| A43 | service à cheval sur 16 h | Plannings > Étiquettes |  | rangé selon l'heure de début | rangé selon l'heure de début |  | Un service de 10h à 19h est au-dessus de la barre. | déduit |
| A44 | période de la vue Étiquettes | Plannings > Étiquettes |  | semaine seulement | semaine seulement |  | Les absences n'y figurent pas. | vu |
| A45 | impression | Plannings > Outils | équipe | non proposée avec les deux équipes affichées | Version PDF heures planifiées ou réelles |  | Réglages (Configuration > Impression) : paysage ; taille normale (petite, normale, grande) ; total des heures : oui ; services des autres équipes : non ; dimanche : non ; colonne émargements : oui. | vu |
| A46 | application mobile |  |  | vues chronologique et semaine | vues chronologique et semaine |  | Créer, modifier, supprimer services et absences : oui, selon le rôle. Publier, dépublier, dupliquer, valider en lot : web seulement. | lu dans l'aide |

### Description par vue

**Jour.** Une ligne par personne, frise horaire, ligne d'effectifs par équipe. Survol d'un service : la durée remplace les horaires (vu). Étirement par les bords : poignées présentes, non essayé. Clic droit : non essayé dans cette vue.

**Semaine.** Clic simple : panneau de modification à droite (vu). Clic droit : aucun menu dans la page (vu). Survol : durée et case de sélection (vu). Glisser : déplacer à gauche, dupliquer à droite (lu dans l'aide), non essayé (modifierait le planning).

**Mois.** Survol : fiche du service (vu). Cadenas sur les jours de paie verrouillés (vu). Clic et glisser : non essayé (modifierait le planning).

**Étiquettes.** Une ligne par étiquette utilisée, le nom de la personne dans la carte, barre à 16 h (vu). Pas d'icône Favoris ni Affichage (vu). Clic et glisser : non essayé (modifierait le planning).

## G. Congés, absences, compteurs

G1. Liste dans l'ordre de l'écran, lue dans « Modifier une absence » à Bello Mio (28 motifs). Elle n'a pas été ouverte à Piccola Mia. Trois motifs sont remontés en tête : arrêt maladie, congé payé, repos hebdomadaire. **Absents de cette liste : RTT, repos compensateur, récupération de jour férié, retard**, alors qu'ils existent dans la table Silae et le rapport Paies. Unité : l'absence se saisit en demi-journées, avec une durée en heures modifiable.

| n° | libellé | code d'export | unité | payé | compte comme travail | demandable par le salarié | source |
|---|---|---|---|---|---|---|---|
| G1.1 | Absence injustifiée | AB-630 non payé, AB-631 payé | demi-journée et heures | les deux | non trouvé | non trouvé | vu |
| G1.2 | Absence justifiée | AB-630 non payé, AB-631 payé | demi-journée et heures | les deux | non trouvé | non trouvé | vu |
| G1.3 | Accident de trajet | aucun | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.4 | Accident du travail | AB-120 | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.5 | Arrêt maladie | AB-100 | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.6 | Chômage partiel | AB-609 | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.7 | Congé de présence parentale | aucun | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.8 | Congé maternité | AB-200 | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.9 | Congé parental d'éducation | AB-230 | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.10 | Congé paternité | AB-210 | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.11 | Congé pathologique prénatal | aucun | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.12 | Congé payé | AB-300 | demi-journée et heures | oui | non trouvé | non trouvé | vu |
| G1.13 | Congé sans solde | AB-632 | demi-journée et heures | non | non trouvé | non trouvé | vu |
| G1.14 | Congé supplémentaire de naissance | aucun | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.15 | Congés pour examen | aucun | demi-journée et heures | les deux | non trouvé | non trouvé | vu |
| G1.16 | Délégation CSE | aucun | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.17 | Formation | AB-410 | demi-journée et heures | oui | non trouvé | non trouvé | vu |
| G1.18 | Indisponibilité ponctuelle | aucun | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.19 | Jour férié | AB-301 | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.20 | Maladie professionnelle | AB-110 | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.21 | Mise à pied conservatoire | AB-641 | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.22 | Mise à pied disciplinaire | AB-640 | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.23 | Rentrée scolaire | aucun | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.24 | Repos compensateur d'habillement | AB- (incomplet) | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.25 | Repos compensateur de nuit | AB- (incomplet) | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.26 | Repos hebdomadaire | aucun | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.27 | Visite médicale | AB- (incomplet) | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |
| G1.28 | Évènement familial | AB- (incomplet), 12 sous-motifs sans code | demi-journée et heures | non trouvé | non trouvé | non trouvé | vu |

Les 12 sous-motifs d'événement familial : enfant malade indemnisé, déménagement, décès (beaux-parents, conjoint, enfant, frère ou sœur, grand-parents, parent), handicap de l'enfant, mariage d'un enfant, mariage ou PACS, naissance ou adoption.

| n° | paramètre | chemin dans Combo | niveau | valeur Bello Mio | valeur Piccola Mia | autres valeurs possibles | remarque | source |
|---|---|---|---|---|---|---|---|---|
| G2 | motif personnalisé |  |  | non trouvé | non trouvé |  |  | vu |
| G3 | « Congés payés » | Configuration > Établissements et plannings > (établissement) > Règles sociales | établissement | ouvrable, 2,5 j par mois, 1er juin au 31 mai | ouvrable, 2,5 j par mois, **15 avril au 14 avril** | 5 jours ouvrés, 6 ouvrables, 7 jours (Espagne) | DIFFÉRENCE. Demi-journée possible. Compteurs N-1 et N séparés. Ordre de consommation, fractionnement, ancienneté, solde négatif : non trouvé. | vu |
| G4 | solde de départ | RH > Compteurs de congés payés > « Modifier les compteurs » | salarié | non ouvert (risque) | non ouvert (risque) |  | Colonnes : Acquis, Pris, Solde pour N-1 et N, Solde total. | vu |
| G5 | « Délai de prévenance demandes de congé » | Configuration > Préférences | compte | 30 jours | 30 jours |  | Durée maximale, niveaux de validation, plafond, périodes bloquées : non trouvé. Page « Demandes d'absence » : à traiter, traitées, expirées, calendrier. | vu |
| G6 | « Politiques de RTT » | Configuration | compte | aucune | aucune |  |  | vu |
| G7 | « Activer les repos compensateurs pour les contrats éligibles < 35h » | Configuration > Établissements et plannings > (établissement) > Planification > Compteurs | établissement | non | oui | oui ou non | DIFFÉRENCE. Combo demande de vérifier les soldes avant tout changement. Congés : actifs. RTT : inactif. | vu |
| G8 | jours fériés | Configuration > Convention collective | établissement | colonne « Jours fériés 100% » au rapport Paies | colonne « Jours fériés 100% » au rapport Paies |  | Liste retenue, 1er mai, ancienneté, solidarité : non trouvé. Code « 1er mai » présent mais décoché dans Silae. | vu |
| G9 | valeur d'un jour d'absence | Plannings | salarié | férié : contrat ÷ 5 ; congé payé : contrat ÷ 6 | férié : contrat ÷ 5 ; congé payé : contrat ÷ 6 | modifiable absence par absence | Calcul vérifié sur plusieurs compteurs. Le congé du samedi 26 décembre comptait pour 0 dans la semaine de l'équipe Cuisine. | déduit |
| G10 | « Pas disponible » | Plannings | salarié | option d'affichage « Dispos » | bandeau gris au-dessus du jour, motif libre |  | Effet sur la planification : à demander au gérant. | vu |

## H. Heures supplémentaires, lissage, modulation, repos compensateur

| n° | paramètre | chemin dans Combo | niveau | valeur Bello Mio | valeur Piccola Mia | autres valeurs possibles | remarque | source |
|---|---|---|---|---|---|---|---|---|
| H1 | « Majoration heures sup. » | Configuration > Convention collective | établissement | 35 à 39 h, 39 à 43 h, 43 h et plus | 35 à 43 h : 25 % ; 43 h et plus : 50 % | non modifiable ici | DIFFÉRENCE. Conforme à l'attendu. | vu |
| H2 | heures complémentaires | Rapports > Paies | établissement | colonnes 10 % et 25 % | colonnes 10 % et 25 % |  | Seuils un dixième et un tiers : non affichés. | vu |
| H3 | « Lisser les heures par défaut » | Configuration > Paie | compte | oui | oui | oui ou non | « Le lissage permet de calculer les heures supplémentaires par mois, et non par semaine. » Combo ajoute un avertissement de risque vis-à-vis du droit du travail. « H. supp lissées » aussi activé sur la période de novembre. | vu |
| H4 | semaine à cheval sur deux mois |  |  | la semaine entière passe à la période suivante | la semaine entière passe à la période suivante |  | Règle donnée pour le compteur mensuel. | lu dans l'aide |
| H5 | contrat à 39 h | Rapports > Paies |  | à demander au gérant | à demander au gérant |  | Combo indique que la majoration est déjà dans le salaire mensuel pour un contrat supérieur à 35 h. | vu |
| H6 | « Entrée / sortie » | Rapports > Paies > Absences |  | colonne séparée | colonne séparée |  | Semaine d'entrée ou de sortie : à demander au gérant. | vu |
| H7 | service non validé ou non pointé |  |  | à demander au gérant | à demander au gérant |  | Selon l'aide, seul un planning publié sert au suivi et à la paie. | lu dans l'aide |
| H8 | « Nouvelle période d'aménagement du temps de travail » | (établissement) > Modulation > Créer une période | établissement | formulaire lu puis quitté, rien créé | aucune période | Modulation ou Lissage | Champs : dates, heures à réaliser sur l'année (1607 proposé), temps plein avec plafond (42 h) et plancher (0 h) par semaine, temps partiel, équipes modulées. Réglable par salarié. | vu |
| H9 | « Horaires indicatifs » | (établissement) > Forfait jours | établissement | affichage : non. Par défaut 09:00 à 12:30 et 14:00 à 17:30 | affichage : non. Par défaut 09:00 à 12:30 et 14:00 à 17:30 | oui ou non | Ne servent pas au décompte. Masquer les compteurs des forfaits jour : non trouvé. | vu |
| H10 | repos compensateurs | Rapports > Paies > Repos compensateurs | salarié | désactivé | activé |  | DIFFÉRENCE. Par tranche : heures, repos compensateur, à payer ; puis total à payer, total à compenser, solde. Équivalence en temps : à demander au gérant. | vu |
| H11 | contingent annuel |  |  | non trouvé | non trouvé |  |  | vu |
| H12 | nuit, dimanche, coupure | Configuration > Convention collective | établissement | aucune règle de nuit affichée | 0h à 2h : 10 % ; 2h à 6h : 30 % |  | DIFFÉRENCE. Aucune majoration du dimanche. Coupures : une colonne au rapport Paies, unité et durée minimale non trouvé. | vu |

## I. Paie

| n° | paramètre | chemin dans Combo | niveau | valeur Bello Mio | valeur Piccola Mia | autres valeurs possibles | remarque | source |
|---|---|---|---|---|---|---|---|---|
| I1 | « Périodes de paies » | Rapports > Paies | compte | mois civil ; décembre du 1er au 11 | mois civil ; décembre du 1er au 11 | dates libres | Étiquettes : Entrées, Sorties, Extras, types de contrat. Une période couvre les deux établissements. | vu |
| I2 | « Verrouiller », « Déverrouiller » | Rapports > Paies | compte | décembre (1er au 11), novembre et octobre verrouillés | décembre (1er au 11), novembre et octobre verrouillés |  | Bloque l'ajout de services et d'absences. Droit : Propriétaire et Directeur ; Manager non. Admin : non relevé. | vu |
| I3 | options de paie | Configuration > Paie | compte | Lisser les heures : oui. Inclure les repos et absences dans les heures normales : oui. Matricules automatiques : non. Afficher les primes : oui | Lisser les heures : oui. Inclure les repos et absences dans les heures normales : oui. Matricules automatiques : non. Afficher les primes : oui |  | Aucun bouton Enregistrer sur cette page : ces interrupteurs semblent s'enregistrer seuls. | vu |
| I4 | onglet Heures travaillées | Rapports > Paies > (période) |  | … Compl. 10 et 25 %, Supp. 10, 20, 50 %, Jours fériés 100 % | … Compl. 10 et 25 %, Supp. 25 et 50 %, Jours fériés 100 %, Nuit 10 et 30 % | heures ou décimales | DIFFÉRENCE | vu |
| I4 bis | onglet Absences | Rapports > Paies > (période) |  | non relevé | Payées, Non-rémunérées, Indemnisées : jours fériés, congés payés, injustifié, justifié, examen, RTT, RC, récup. JF, autres, entrée / sortie, retard, sans solde, présence parentale, mise à pied, arrêt maladie |  |  | vu |
| I4 ter | onglet Autres éléments de paie | Rapports > Paies > (période) |  | non relevé | avantage en nature, indemnité repas, tickets restaurant, prime panier, jours travaillés, coupures, formation, transport, visite médicale, délégation CSE, primes, acomptes et indemnités |  |  | vu |
| I4 quater | onglet Jours fériés | Rapports > Paies > (période) |  | non relevé | heures jours fériés, repos, à payer, solde |  |  | vu |
| I5 | « Modèles de primes, d'acomptes, et d'indemnités » | Configuration > Établissements et plannings > (établissement) > Règles sociales | établissement | « Prime Noël », code 6413 | aucun |  | DIFFÉRENCE. Récurrence : non trouvé. Sortie dans le fichier : non visible sans modifier. | vu |
| I6 | « SILAE » | Rapports > Paies > (période) > Exports | établissement | même menu attendu, non rouvert | Export comptable, SILAE, Absences, EVP, Export détaillé |  | Options après le clic : non ouvert (risque). | vu |
| I8 | salariés exclus |  | salarié | ceux sans matricule | ceux sans matricule |  | Ils sont laissés de côté sans message. Une ligne au code inconnu de Silae est ignorée sans erreur. Extras, forfait jour, direction : non visible sans modifier. | lu dans l'aide |
| I9 | « Export comptable », « Heures de nuit », « Dimanches travaillés » | Exports | compte | comptable : trois feuilles (EVP, Absences, Synthèse) | comptable : trois feuilles (EVP, Absences, Synthèse) |  | Nuit et dimanches sont deux exports séparés. Un dimanche compte dès qu'un service commence ou finit ce jour-là. Les deux colonnes « Jours fériés chômés (h) » : non visible sans modifier. | vu |
| I10 | autres exports | Rapports, Équipe, RH |  | chômage partiel ; compteurs de repos compensateurs ; productivité ; EVP et absences (deux établissements) ; liste du personnel ; registre unique ; entrées ; congés payés ; forfaits jours ; suivi des émargements | chômage partiel ; compteurs de repos compensateurs ; productivité ; EVP et absences (deux établissements) ; liste du personnel ; registre unique ; entrées ; congés payés ; forfaits jours ; suivi des émargements |  | Un onglet « Historique des exports » garde les fichiers. | vu |
| I11 | pourboires |  |  | non trouvé | non trouvé |  |  | vu |

### I7. Codes d'export Silae

Chemin : Configuration > Intégration > Silae > Configurer. Une seule table pour tout le compte, donc les mêmes codes pour les deux établissements. Codes modifiables, avec une case pour exporter ou non. Fenêtre fermée sans enregistrer.

**À vérifier avec le cabinet comptable.** Piccola Mia a une majoration de nuit de 30 % entre 2h et 6h, mais la ligne « Heures de nuit (30%) » n'a ni code ni case cochée : ces heures ne sortiraient pas (déduit). Quatre lignes cochées ont un code incomplet, « AB- » seul.

| n° | variable | code exporté BM et PM | exporté | réglable | source |
|---|---|---|---|---|---|
| I7.1 | Absence formation rémunérée | AB-410 | oui | oui | vu |
| I7.2 | Absence formation rémunérée, sous-lignes | vide | non | oui | vu |
| I7.3 | Absence injustifiée - Non payé | AB-630 | oui | oui | vu |
| I7.4 | Absence injustifiée - Payé | AB-631 | oui | oui | vu |
| I7.5 | Absence justifiée - Non payé | AB-630 | oui | oui | vu |
| I7.6 | Absence justifiée - Payé | AB-631 | oui | oui | vu |
| I7.7 | Accident de trajet | vide | non | oui | vu |
| I7.8 | Accident du travail - Initial | AB-120 | oui | oui | vu |
| I7.9 | Accident du travail - Extension | vide | non | oui | vu |
| I7.10 | Arrêt maladie - Initial | AB-100 | oui | oui | vu |
| I7.11 | Arrêt maladie - Extension | vide | non | oui | vu |
| I7.12 | Chômage partiel | AB-609 | oui | oui | vu |
| I7.13 | Congé de présence parentale | vide | non | oui | vu |
| I7.14 | Congé maternité | AB-200 | oui | oui | vu |
| I7.15 | Congé parental d'éducation | AB-230 | oui | oui | vu |
| I7.16 | Congé paternité | AB-210 | oui | oui | vu |
| I7.17 | Congé pathologique prénatal | vide | non | oui | vu |
| I7.18 | Congé sans solde | AB-632 | oui | oui | vu |
| I7.19 | Congés Payés | AB-300 | oui | oui | vu |
| I7.20 | Congés pour examen | vide | non | oui | vu |
| I7.21 | Congé supplémentaire de naissance | vide | non | oui | vu |
| I7.22 | Coupures | EV-nb-coupure | non | oui | vu |
| I7.23 | Délégation CSE | vide | non | oui | vu |
| I7.24 | Entrée / Sortie | Entrée / Sortie | oui | oui | vu |
| I7.25 | Évènement familial | AB- (incomplet) | oui | oui | vu |
| I7.26 | Évènement familial, 12 sous-motifs | vide | non | oui | vu |
| I7.27 | Heures complémentaires (5%) | vide | non | oui | vu |
| I7.28 | Heures complémentaires (10%) | HS-HC10 | oui | oui | vu |
| I7.29 | Heures complémentaires (25%) | HS-HC25 | oui | oui | vu |
| I7.30 | Heures de nuit (0%) | EV-HNuit-0 | oui | oui | vu |
| I7.31 | Heures de nuit (10%) | EV-HNuit24-2 | oui | oui | vu |
| I7.32 | Heures de nuit (25%) | EV-HNuit2-6 | oui | oui | vu |
| I7.33 | Heures de nuit (30%) | vide | non | oui | vu |
| I7.34 | Heures de nuit (50%) | EV-HNuit | oui | oui | vu |
| I7.35 | Heures de nuit (5%, 20%) | vide | non | oui | vu |
| I7.36 | Heures manquantes au contrat | Heures manquantes au contrat | oui | oui | vu |
| I7.37 | Heures normales | Heures normales | oui | oui | vu |
| I7.38 | Heures supplémentaires (00%) | HS-HS00 | oui | oui | vu |
| I7.39 | Heures supplémentaires (10%) | HS-HS10 | oui | oui | vu |
| I7.40 | Heures supplémentaires (15%) | HS-HS15 | oui | oui | vu |
| I7.41 | Heures supplémentaires (20%) | HS-HS20 | oui | oui | vu |
| I7.42 | Heures supplémentaires (25%) | HS-HS25 | oui | oui | vu |
| I7.43 | Heures supplémentaires (50%) | HS-HS50 | oui | oui | vu |
| I7.44 | Heures supplémentaires (100%) | vide | non | oui | vu |
| I7.45 | Heures travaillées | Heures travaillées | oui | oui | vu |
| I7.46 | Heures travaillées (extra) | Heures travaillées (extra) | oui | oui | vu |
| I7.47 | Heures travaillées majorées (1er mai) | C01 | non | oui | vu |
| I7.48 | Dimanche 15, 20, 25, 30, 100% | HS-HS15-D, HS-HS20-D, HS-HS25-D, HS-HS30-D, HS-HS100-D | oui | oui | vu |
| I7.49 | Dimanche 10, 33, 50% | vide | non | oui | vu |
| I7.50 | Heures travaillées majorées (jours fériés) | EV-Hférié | oui | oui | vu |
| I7.51 | Jours fériés chômés (heures) | AB-301 | oui | oui | vu |
| I7.52 | Maladie professionnelle - Initial | AB-110 | oui | oui | vu |
| I7.53 | Maladie professionnelle - Extension | vide | non | oui | vu |
| I7.54 | Mise à pied conservatoire | AB-641 | oui | oui | vu |
| I7.55 | Mise à pied disciplinaire | AB-640 | oui | oui | vu |
| I7.56 | Nombre total de jours travaillés | Nombre total de jours travaillés | oui | oui | vu |
| I7.57 | Note transport | Note transport | oui | oui | vu |
| I7.58 | Nouveau solde RCR | Nouveau solde RCR | oui | oui | vu |
| I7.59 | RCR à payer | RCR à payer | oui | oui | vu |
| I7.60 | Rentrée scolaire | vide | non | oui | vu |
| I7.61 | Repas : Avantage en nature | EV-A01 | oui | oui | vu |
| I7.62 | Repas : Indemnité repas | EV-A02 | oui | oui | vu |
| I7.63 | Repas : Prime de panier | EV-PrimePanier | oui | oui | vu |
| I7.64 | Repas : Titre Restaurant | EV-TitreRestaurant | oui | oui | vu |
| I7.65 | Repos compensateur de nuit | AB- (incomplet) | oui | oui | vu |
| I7.66 | Repos compensateur de remplacement | AB-335 | oui | oui | vu |
| I7.67 | Repos compensateur d'habillement | AB- (incomplet) | oui | oui | vu |
| I7.68 | Repos compensateur jour férié (H) | vide | non | oui | vu |
| I7.69 | Retard | AB-630 | oui | oui | vu |
| I7.70 | RTT | AB-310 | oui | oui | vu |
| I7.71 | Solde de modulation | Solde de modulation | oui | oui | vu |
| I7.72 | Visite médicale | AB- (incomplet) | oui | oui | vu |

Lignes sorties en libellé clair et non en code : entrée / sortie, heures manquantes, heures normales, heures travaillées, heures travaillées (extra), nombre de jours travaillés, note transport, nouveau solde RCR, RCR à payer, solde de modulation.

## J. Droits, rôles, fiche salarié

| n° | paramètre | chemin dans Combo | niveau | valeur Bello Mio | valeur Piccola Mia | autres valeurs possibles | remarque | source |
|---|---|---|---|---|---|---|---|---|
| J1 | « Rôles et permissions » | Configuration | compte | actifs : Propriétaire, Admin, Directeur standard, Manager standard, Employé standard | actifs : Propriétaire, Admin, Directeur standard, Manager standard, Employé standard | inactifs : RH, Directeur avancé, Manager avancé, Manager restreint, Employé avancé | Dix rôles prédéfinis. Aucun rôle comptable ni création de rôle libre vus. | vu |
| J3 | portée des droits | Configuration > Rôles et permissions |  | « périmètre accessible » | « périmètre accessible » |  | Les droits portent sur les établissements et équipes ouverts à la personne ; réglage dans sa fiche. | déduit |
| J4 | onglet « Planification et accès » | fiche du gérant | salarié | non ouvert (risque) | non ouvert (risque) |  | fiche à ouvrir par le gérant | dit par le gérant |
| J5 | onglet « Contrat » | fiche du gérant | salarié | non ouvert (risque) | non ouvert (risque) |  | fiche à ouvrir par le gérant | dit par le gérant |

### J2. Matrice des permissions

« fixe » : Combo ne permet pas de changer la valeur ; sinon c'est un interrupteur. Propriétaire : toutes les permissions de ses 11 domaines sont actives (69 sur 69). Employé : « n. p. » signifie que la permission n'est pas proposée pour ce rôle ; ses deux permissions du domaine Documents sont actives, libellés non dépliés. La colonne « limitable » suit le libellé : « périmètre accessible ».

| n° | permission | Propriétaire | Directeur standard | Manager standard | Employé standard | limitable à un établissement ou une équipe | source |
|---|---|---|---|---|---|---|---|
| J2.1 | Accéder aux plannings non publiés de son périmètre accessible | oui | oui, fixe | oui, fixe | n. p. | oui | vu |
| J2.2 | Accéder aux plannings publiés de son périmètre accessible | oui | oui, fixe | oui, fixe | oui, fixe | oui | vu |
| J2.3 | Peut voir le planning des autres membres de son équipe | oui | oui, fixe | oui, fixe | oui | oui | vu |
| J2.4 | Créer, modifier et publier les plannings | oui | oui, fixe | oui, fixe | n. p. | sans objet ou non précisé | vu |
| J2.5 | Modifier les plannings publiés et valider les shifts de son périmètre accessible | oui | oui | oui | n. p. | oui | vu |
| J2.6 | Visualiser les alertes et compteurs sur le planning | oui | oui, fixe | oui, fixe | n. p. | sans objet ou non précisé | vu |
| J2.7 | Publier les plannings malgré des alertes bloquantes | oui | oui, fixe | non | n. p. | sans objet ou non précisé | vu |
| J2.8 | Accéder aux coûts réels de l'ensemble des shifts dans le panneau d'analyses | oui | oui | oui | n. p. | sans objet ou non précisé | vu |
| J2.9 | Visualiser les ratios de productivité dans le panneau d'analyses | oui | oui, fixe | oui, fixe | n. p. | sans objet ou non précisé | vu |
| J2.10 | Modifier les repas des collaborateurs de son périmètre accessible | oui | oui, fixe | oui | non | oui | vu |
| J2.11 | Consulter son total d'heures planifiées et réelles sur la semaine | oui | oui, fixe | oui, fixe | oui | sans objet ou non précisé | vu |
| J2.12 | Saisir ses heures réelles | oui | oui | oui | non | sans objet ou non précisé | vu |
| J2.13 | Valider/dévalider ses heures réelles | oui | oui | non | n. p. | sans objet ou non précisé | vu |
| J2.14 | Saisir les heures réelles de son périmètre accessible | oui | oui | oui | n. p. | oui | vu |
| J2.15 | Dévalider les heures réelles | oui | oui | oui | n. p. | sans objet ou non précisé | vu |
| J2.16 | Revaloriser les absences | oui | oui | oui | n. p. | sans objet ou non précisé | vu |
| J2.17 | Consulter ses feuilles de présence / Consulter ses temps de travail depuis son profil | oui | oui | oui | oui | sans objet ou non précisé | vu |
| J2.18 | Gérer les politiques de congés payés | oui | oui | non, fixe | n. p. | sans objet ou non précisé | vu |
| J2.19 | Accéder à la page Compteurs de congés payés de l'onglet RH | oui | oui | oui | n. p. | sans objet ou non précisé | vu |
| J2.20 | Modifier les compteurs de congés payés de son périmètre accessible | oui | non | non | n. p. | oui | vu |
| J2.21 | Gérer les politiques de RTT | oui | non | non, fixe | n. p. | sans objet ou non précisé | vu |
| J2.22 | Gérer les compteurs de RTT, récupération JF et Repos Compensateur (RC) de son périmètre accessible | oui | oui | oui | n. p. | oui | vu |
| J2.23 | Consulter, créer, valider, modifier et supprimer les demandes d'absences de son périmètre accessible | oui | oui | oui | n. p. | oui | vu |
| J2.24 | Consulter le numéro de téléphone et l'email de son périmètre accessible depuis la page Équipe | oui | oui | oui | oui | oui | vu |
| J2.25 | Accéder au profil des collaborateurs de son périmètre accessible | oui | oui, fixe | non | n. p. | oui | vu |
| J2.26 | Modifier les informations personnelles des collaborateurs de son périmètre accessible | oui | oui | non | n. p. | oui | vu |
| J2.27 | Consulter les informations sensibles des collaborateurs de son périmètre accessible | oui | oui | non | n. p. | oui | vu |
| J2.28 | Ajouter, modifier et supprimer les informations sensibles des collaborateurs de son périmètre accessible | oui | oui | non | n. p. | oui | vu |
| J2.29 | Créer un nouveau collaborateur sur son périmètre accessible | oui | oui | non | n. p. | oui | vu |
| J2.30 | Rendre les collaborateurs créés directement planifiables | oui | oui | non | n. p. | sans objet ou non précisé | vu |
| J2.31 | Transférer des collaborateurs d'un responsable hiérarchique à un autre sur son périmètre accessible | oui | non | non, fixe | n. p. | oui | vu |
| J2.32 | Supprimer un collaborateur sur son périmètre accessible | oui | non | non, fixe | n. p. | oui | vu |
| J2.33 | Modifier les accès aux équipes aux profils de mon périmètre accessible | oui | oui | non | n. p. | oui | vu |
| J2.34 | Inviter des utilisateurs sur le compte | oui | oui, fixe | oui | n. p. | sans objet ou non précisé | vu |
| J2.35 | Consulter les informations de la modulation du temps de travail des collaborateurs de son périmètre accessible | oui | oui | oui | n. p. | oui | vu |
| J2.36 | Accéder à son profil utilisateur | oui | oui, fixe | oui, fixe | oui, fixe | sans objet ou non précisé | vu |
| J2.37 | Gérer son profil utilisateur | oui | oui | oui | oui | sans objet ou non précisé | vu |
| J2.38 | Ajouter, modifier et supprimer ses informations sensibles | oui | oui | oui | oui | sans objet ou non précisé | vu |
| J2.39 | Consulter les contrats et avenants de son périmètre accessible | oui | oui, fixe | oui, fixe | n. p. | oui | vu |
| J2.40 | Consulter les salaires des contrats et avenants de son périmètre accessible | oui | oui | non | n. p. | oui | vu |
| J2.41 | Créer, modifier et supprimer les contrats et avenants de son périmètre accessible | oui | oui | oui | n. p. | oui | vu |
| J2.42 | Consulter ses contrats et avenants depuis son profil | oui | oui, fixe | oui, fixe | oui, fixe | sans objet ou non précisé | vu |
| J2.43 | Créer, modifier et supprimer ses contrats et avenants | oui | oui | non, fixe | n. p. | sans objet ou non précisé | vu |
| J2.44 | Créer, modifier et supprimer les modèles de primes | oui | oui, fixe | non, fixe | n. p. | sans objet ou non précisé | vu |
| J2.45 | Consulter les avantages salariaux des collaborateurs de son périmètre accessible | oui | oui | oui | n. p. | oui | vu |
| J2.46 | Créer, modifier, supprimer les avantages salariaux des collaborateurs de son périmètre accessible | oui | oui | non | n. p. | oui | vu |
| J2.47 | Consulter ses avantages salariaux depuis son profil | oui | oui, fixe | oui, fixe | oui (déduit) | sans objet ou non précisé | vu |
| J2.48 | Créer, modifier, supprimer ses avantages salariaux depuis son profil | oui | oui | non | n. p. | sans objet ou non précisé | vu |
| J2.49 | Consulter et télécharger les documents des collaborateurs de son périmètre accessible | oui | oui | oui | n. p. | oui | vu |
| J2.50 | Ajouter, modifier et supprimer les documents des collaborateurs de son périmètre accessible | oui | oui | oui | n. p. | oui | vu |
| J2.51 | Générer des documents sur son profil et sur le profil des collaborateurs de son périmètre accessible | oui | oui | oui | voir note | oui | vu |
| J2.52 | Consulter et télécharger ses documents depuis son profil | oui | oui, fixe | oui, fixe | voir note | sans objet ou non précisé | vu |
| J2.53 | Modifier ses documents depuis son profil | oui | oui, fixe | oui, fixe | voir note | sans objet ou non précisé | vu |
| J2.54 | Importer des documents sur son profil | oui | oui | oui | voir note | sans objet ou non précisé | vu |
| J2.55 | Envoyer des documents à signer aux collaborateurs de son périmètre accessible | oui | oui | non | n. p. | oui | vu |
| J2.56 | Peut gérer les documents de paie des collaborateurs de mon périmètre accessible | oui | non | non | n. p. | oui | vu |
| J2.57 | Accéder à l'onglet RH hors compteurs de congés payés | oui | oui | non | n. p. | sans objet ou non précisé | vu |
| J2.58 | Télécharger le registre unique du personnel et la liste du personnel | oui | oui, fixe | oui | n. p. | sans objet ou non précisé | vu |
| J2.59 | Accéder à l'onglet Rapports | oui | oui | non | n. p. | sans objet ou non précisé | vu |
| J2.60 | Exporter les rapports de paie | oui | oui | non | n. p. | sans objet ou non précisé | vu |
| J2.61 | Créer, modifier, supprimer, verrouiller ou déverrouiller les périodes d'éléments variables de paie (EVP) | oui | oui | non | n. p. | sans objet ou non précisé | vu |
| J2.62 | Lire les informations des établissements accessibles | oui | oui, fixe | non, fixe | n. p. | oui | vu |
| J2.63 | Mettre à jour les informations des établissements accessibles | oui | oui | non, fixe | n. p. | oui | vu |
| J2.64 | Archiver/désarchiver et supprimer des établissements accessibles | oui | oui | non, fixe | n. p. | oui | vu |
| J2.65 | Accéder à la configuration du compte | oui | oui, fixe | non, fixe | n. p. | sans objet ou non précisé | vu |
| J2.66 | Accéder au tableau de bord | oui | non | non, fixe | n. p. | sans objet ou non précisé | vu |
| J2.67 | Accéder au chat de Combo AI | oui | oui | oui | n. p. | sans objet ou non précisé | vu |

## K. Notifications

| n° | paramètre | chemin dans Combo | niveau | valeur Bello Mio | valeur Piccola Mia | autres valeurs possibles | remarque | source |
|---|---|---|---|---|---|---|---|---|
| K1 | liste des notifications |  |  | pas de page unique | pas de page unique |  | Réglages dispersés : SMS (compte), retard (pointeuse), « Mes préférences » (utilisateur), « Prévenir l'utilisateur » (service). | vu |
| K2 | publication et modification |  | salarié | e-mail, SMS, notification | e-mail, SMS, notification |  | Une modification après publication prévient par e-mail. Retard : responsable, après 10 min. Rappel avant service, pointage oublié, échange, récapitulatif : non trouvé. | lu dans l'aide |
| K3 | « Notifications SMS » | Configuration > Notifications SMS | salarié | colonnes : Collaborateur.rice, Établissement, Équipe, E-mail, Téléphone mobile, E-mail (interrupteur), SMS (interrupteur) | colonnes : Collaborateur.rice, Établissement, Équipe, E-mail, Téléphone mobile, E-mail (interrupteur), SMS (interrupteur) |  |  | vu |
| K4 | « Mes préférences » | menu du profil | utilisateur | quatre alertes e-mail : planning, demandes, suivi et messages ; plannings des deux prochaines semaines non publiés ; informations personnelles modifiées ; statut des DPAE | quatre alertes e-mail : planning, demandes, suivi et messages ; plannings des deux prochaines semaines non publiés ; informations personnelles modifiées ; statut des DPAE |  | Aussi : synchronisation du calendrier et langue (français, espagnol, anglais, italien). Cloche : non ouverte. | vu |

## C. Équipes, postes, étiquettes

| n° | paramètre | chemin dans Combo | niveau | valeur Bello Mio | valeur Piccola Mia | autres valeurs possibles | remarque | source |
|---|---|---|---|---|---|---|---|---|
| C1 | « Organisation des plannings (équipes) » | Configuration > Établissements et plannings > (établissement) > Planification | établissement | Cuisine, Salle | Shop |  | Couleur d'équipe : aucune vue. Rôle qui les gère : fiche du salarié. | vu |
| C3 | « Gestion des emplois » | Configuration | compte | 25 : Vendeur, Agent de maitrise, Responsable, Commis de cuisine, Baman, Barman, Chef de rang, Cheffe de rang, Commis de salle, Commis de pizza, Chef(fe) de rang, Plongeur, Barmaid, Vendeuse, Chef de partie, Pizzaïolo, Manager, Gérant, Gérante, Chef cuisinier, Cuisinière / vendeuse, Chef de cuisine, Serveuse, Chef de rang junior, Cuisinier | 25 : Vendeur, Agent de maitrise, Responsable, Commis de cuisine, Baman, Barman, Chef de rang, Cheffe de rang, Commis de salle, Commis de pizza, Chef(fe) de rang, Plongeur, Barmaid, Vendeuse, Chef de partie, Pizzaïolo, Manager, Gérant, Gérante, Chef cuisinier, Cuisinière / vendeuse, Chef de cuisine, Serveuse, Chef de rang junior, Cuisinier |  | Plusieurs doublons. Un bouton « Regrouper les emplois » existe. | vu |
| C4 | équipe, emploi, étiquette |  |  | l'étiquette donne la couleur du service | l'étiquette donne la couleur du service |  | Équipe : groupe du planning. Emploi : intitulé du compte. Aucun « poste » distinct vu. | déduit |
| C5 | masquer une personne | fiche du salarié | salarié | possible | possible |  | Un article d'aide porte ce titre ; emplacement exact non vérifié. | lu dans l'aide |
| C6 | menu Équipe | Équipe |  | colonnes : Collaborateur, Rôle, Email, Mobile, Rattachement, Invitation | colonnes : Collaborateur, Rôle, Email, Mobile, Rattachement, Invitation |  | Filtres : établissement et équipe, rôle, type de contrat, actifs, tri. Onglet « Congés et Absences » : non ouvert (risque). | vu |
| C7 | « Nouvel collaborateur » | Équipe > Ajouter un collaborateur | salarié | obligatoires : prénom, nom de naissance, nom de famille, heure de début de contrat, mesure du temps de travail, établissement par défaut, équipe | obligatoires : prénom, nom de naissance, nom de famille, heure de début de contrat, mesure du temps de travail, établissement par défaut, équipe |  | Autres : matricule, date de naissance, e-mail, téléphones, plannings par SMS, date de début, type de contrat, heures par semaine, étiquettes prioritaires, responsable. Aucune option d'invitation affichée. Fermé par la croix. | vu |

### C2. Étiquettes

L'assignation automatique s'appuie sur ce rattachement : aucun interrupteur par étiquette vu. Couleurs en RVB.

| n° | équipe | étiquette | couleur | rattachée à des personnes | source |
|---|---|---|---|---|---|
| C2.1 | BM Cuisine | Accueil | 242, 233, 138 | oui | vu |
| C2.2 | BM Cuisine | Bureau | 135, 196, 244 | oui | vu |
| C2.3 | BM Cuisine | Chaud (pâtes) | 254, 202, 117 | oui | vu |
| C2.4 | BM Cuisine | Chaud (viande) | 248, 185, 131 | oui | vu |
| C2.5 | BM Cuisine | Formation | 233, 204, 139 | oui | vu |
| C2.6 | BM Cuisine | Froid | 247, 169, 125 | oui | vu |
| C2.7 | BM Cuisine | Labo | 208, 218, 136 | non | vu |
| C2.8 | BM Cuisine | Pizza (une part) | 233, 153, 132 | oui | vu |
| C2.9 | BM Cuisine | Pizza (deux parts) | 253, 129, 119 | oui | vu |
| C2.10 | BM Cuisine | Plonge | 246, 105, 128 | oui | vu |
| C2.11 | BM Salle | Accueil | 242, 233, 138 | oui | vu |
| C2.12 | BM Salle | Bar | 229, 147, 168 | oui | vu |
| C2.13 | BM Salle | Bureau | 135, 196, 244 | oui | vu |
| C2.14 | BM Salle | Formation | 233, 204, 139 | oui | vu |
| C2.15 | BM Salle | Froid | 225, 177, 157 | non | vu |
| C2.16 | BM Salle | Pizza (deux parts) | 225, 157, 160 | oui | vu |
| C2.17 | BM Salle | Run F. | 179, 162, 251 | non | vu |
| C2.18 | BM Salle | Run O. | 202, 185, 241 | non | vu |
| C2.19 | BM Salle | Salle F. | 159, 172, 223 | oui | vu |
| C2.20 | BM Salle | Salle M. | 153, 180, 218 | oui | vu |
| C2.21 | BM Salle | Salle O. | bleu, non mesuré | oui | vu |
| C2.22 | PM Shop | Bureau | 175, 197, 238 | oui | vu |
| C2.23 | PM Shop | Évènement | 254, 202, 117 | oui | vu |
| C2.24 | PM Shop | Production F. | 233, 153, 132 | oui | vu |
| C2.25 | PM Shop | Production O. | 253, 129, 119 | oui | vu |
| C2.26 | PM Shop | Shop | 202, 185, 241 | oui | vu |
| C2.27 | PM Shop | Vente C. | 141, 189, 202 | oui | vu |
| C2.28 | PM Shop | Vente F. | 148, 216, 171 | oui | vu |
| C2.29 | PM Shop | Vente O. | 187, 214, 132 | oui | vu |

## L. Rapports, RH, « Mon suivi »

| n° | paramètre | chemin dans Combo | niveau | valeur Bello Mio | valeur Piccola Mia | autres valeurs possibles | remarque | source |
|---|---|---|---|---|---|---|---|---|
| L1 | rapports | Rapports |  | Paies, Émargement, Activité | Paies, Émargement, Activité |  | Colonnes des Paies en I4. | vu |
| L2 | « Activité » | Rapports > Activité |  | colonnes : Événement, Établissement, Date | colonnes : Événement, Établissement, Date |  | Filtres : établissement et équipe, type d'activité, date. Durée de conservation : non trouvé. | vu |
| L3 | module RH | RH |  | voir liste ci-dessous | voir liste ci-dessous |  |  | vu |
| L4 | objectif de productivité | Configuration > Productivité, et (établissement) > Planification | compte et établissement | deux endroits | deux endroits |  | Voir B6 et B6 bis. | vu |
| L5 | « Articles » | Articles |  | petites pages d'information internes | petites pages d'information internes |  | Deux articles fournis par Combo. | vu |

Pages RH (L3), en-têtes seulement :
- Compteurs de congés payés : Collaborateur, Établissement, Équipe, Acquis, Pris et Solde N-1, Acquis, Pris et Solde N, Solde total. Boutons : Exporter, Modifier les compteurs.
- Profils incomplets : Collaborateur, Début du contrat, Informations manquantes.
- Entrées : date d'entrée, équipe, contrat et données d'état civil. Bouton : Exporter les entrées. La page Sorties n'a pas été relevée.
- Fins de période d'essai : fin de période, date d'entrée, collaborateur, équipe, contrat.
- Forfaits jours : forfait, jours travaillés, jours restants, repos pris, repos restants, jours repris. Boutons : Exporter, Voir les établissements à compléter.
- Journal des absences : date, statut, collaborateur, équipe, type, période, durée.
- Titres de séjour : validité, type et numéro de document, statut.
- Modifications de contrat : date, profil modifié, impact, modification, auteur.
- Suivi des émargements : planifié, émargé, validé, écarts validé / émargé et validé / planifié, validé par, commentaire. Bouton : Exporter.
- Signatures de documents : document, date d'envoi, signataires, statut, actions. Bouton : Nouvelle demande de signature.
- Envoi des bulletins de paie : non ouvert (règle 11).
- Analyses : Vue d'ensemble et Absences ouvertes, contenu non lisible ; Effectifs et Heures travaillées non relevées.

## M. Ce que le brief n'avait pas prévu

| n° | paramètre | chemin dans Combo | niveau | valeur Bello Mio | valeur Piccola Mia | autres valeurs possibles | remarque | source |
|---|---|---|---|---|---|---|---|---|
| M1 | pages non citées |  |  | Impression (A45) ; Profils incomplets ; Fins de période d'essai ; Modifications de contrat ; Envoi des bulletins ; Historique des exports ; Calendrier des absences ; synchronisation avec un calendrier personnel ; Abonnement (non ouvert) | Impression (A45) ; Profils incomplets ; Fins de période d'essai ; Modifications de contrat ; Envoi des bulletins ; Historique des exports ; Calendrier des absences ; synchronisation avec un calendrier personnel ; Abonnement (non ouvert) |  |  | vu |
| M2 | nouveautés et options payantes |  |  | « Nouveau » : Rôles et permissions, attribution d'étiquettes pour l'assignation automatique. Combo AI : domaine de permission. Combo Pay : offre payante affichée dans Rapports | « Nouveau » : Rôles et permissions, attribution d'étiquettes pour l'assignation automatique. Combo AI : domaine de permission. Combo Pay : offre payante affichée dans Rapports |  | Le blog de Combo annonce aussi une planification par IA et des exports modulaires. | vu |
| M3 | fonctions particulières |  |  | assignation automatique : oui (A13). Signature électronique : oui. Échange de services et services à pourvoir par les salariés : non trouvé | assignation automatique : oui (A13). Signature électronique : oui. Échange de services et services à pourvoir par les salariés : non trouvé |  | L'aide réserve la signature des feuilles de présence à l'offre People. | vu |
| M4 | surprises |  |  | voir la rubrique 2 | voir la rubrique 2 |  |  | vu |

## 1. Ce que je n'ai pas pu voir et pourquoi

- « Modifier l'établissement » : formulaire hors de la liste autorisée. Les horaires d'ouverture (B2) et l'heure de changement de journée (B3) peuvent s'y trouver.
- Fiches de salarié (C6, G4, J4, J5) : à ouvrir par le gérant sur sa propre fiche.
- Options des exports après le clic (I6, I9) : risque de générer un fichier.
- « Accès API » : peut afficher une clé. « Abonnement » : page de paiement. Cloche, messagerie, Combo Pay, bulletins : non ouverts.
- Tablette de pointage et application mobile : non visibles dans le navigateur.
- Onglets Absences, Autres éléments et Jours fériés du rapport Paies : relevés à Piccola Mia seulement.
- « Analyse » : relevée à Bello Mio en vue Jour seulement.

## 2. Surprises

1. Congés payés de Piccola Mia : période du 15 avril au 14 avril, au lieu du 1er juin au 31 mai.
2. Lissage des heures supplémentaires au mois activé pour les deux établissements, malgré l'avertissement de Combo.
3. Nuit à 30 % de Piccola Mia sans code Silae.
4. Aucune alerte ne bloque la publication.
5. Piccola Mia n'a pas d'identifiant de pointeuse et ses services de décembre ne semblent pas validés, alors que la période du 1er au 11 décembre est verrouillée.
6. La période de paie de décembre s'arrête au 11 pour les deux établissements.
7. Pause par défaut active à Bello Mio dès 3 h de service (le premier audit disait non activée).
8. La pastille « Alertes sur la journée » de la vue Jour liste aussi d'autres jours.
9. Pas d'enveloppe dans la barre du planning.
10. Le repos compensateur, le RTT et le retard ne sont pas dans la liste des absences ouverte à Bello Mio.

## 3. Questions pour le gérant

**Essais devant moi** : A18, A19, A30, A32, A33, A42, sur une semaine future non publiée, avec un seul service d'essai.

**À dire ou à ouvrir** : A4, A8, A23 à A25, A27, A38, F4, F8, F10, G10, H5 à H7, H10 ; votre fiche pour C6, G4, J4 et J5 ; accord pour la cloche.

**À vérifier** : la période de congés de Piccola Mia est-elle voulue ? Pourquoi décembre s'arrête-t-il au 11 ? Le lissage est-il voulu avec le cabinet comptable ?

**Soldes** : congés et repos par personne, à relever vous-même.

**Fichiers à télécharger vous-même et à transmettre au développeur** (I5, I7 à I10) :
- l'export SILAE d'un mois entier de Piccola Mia ;
- l'export comptable d'un mois entier de chaque établissement ;
- l'export « nuit et dimanches » de Piccola Mia : ce sont deux exports dans Combo ;
- le registre du personnel ;
- le PDF d'impression du planning.

## État de Combo à la fin

L'onglet utilisé à la fin est revenu sur Bello Mio, vue Étiquettes, semaine du 21 au 27 décembre 2026. L'onglet du début, auquel je n'avais plus accès, était resté sur Piccola Mia en vue Semaine. À part le téléchargement signalé en tête, je n'ai rien enregistré, créé, publié ni validé.

## Pages d'aide consultées

- https://guide.combohr.com/fr/articles/12137476-comment-comprendre-et-utiliser-les-compteurs-plannings-dans-combo
- https://guide.combohr.com/fr/articles/9716784-comment-creer-ou-modifier-le-planning-depuis-l-application-mobile-combo
- https://guide.combohr.com/fr/articles/907775-les-differentes-vues-de-mon-planning
- https://guide.combohr.com/en/articles/8989586-how-to-save-time-every-week-in-your-combo-schedule
- https://guide.combohr.com/en/articles/2750874-how-to-publish-my-schedule
- https://guide.combohr.com/en/articles/2720818-how-to-export-your-combo-data-to-silae-as-a-flat-csv-file
- https://guide.combohr.com/en/articles/128858-basic-operating-of-the-schedules
- https://combohr.com/fr/blog/combo-2026-nouveautes
