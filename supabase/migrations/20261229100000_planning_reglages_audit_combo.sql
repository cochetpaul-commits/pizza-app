-- APPLIQUÉ à la vraie base le 26/12/2026 (accord de Paul, sauvegarde faite par lui juste avant), sans passer par l'historique des migrations.
-- Planning : réglages recalés sur Combo d'après l'audit du 25/12/2026 (docs/briefs/RAPPORT-AUDIT-COMBO-2026-12-25.md).
-- PAS ENCORE APPLIQUÉE EN PRODUCTION : attend la sauvegarde et l'accord de Paul pour cette action précise.
-- Retour arrière : supabase/retour-arriere/20261229100000_planning_reglages_audit_combo_RETOUR.sql.
-- Ce script ne change que des réglages (données) : aucune table, colonne, règle d'accès ni fonction.
-- Il ne touche ni aux services, ni aux absences, ni aux fiches des salariés, ni aux étiquettes existantes.
-- Idempotent : le relancer ne crée pas de doublon.
--
-- 1. Alertes du planning (aucune n'est bloquante, comme dans Combo)
--    Bello Mio : 6 jours d'affilée au lieu de 5 (E1 sexies). Le reste de ses alertes ne bouge pas.
--    Piccola Mia : aucun réglage enregistré jusqu'ici. 10 h par jour (E1 bis) ; jours d'affilée à 8, comme dans Combo
--    (l'appli sait compter jusque-là depuis le 25/12/2026 : elle regarde huit jours avant le lundi).
-- 2. Pause par défaut : Piccola Mia n'en a pas dans Combo (D1). Bello Mio est déjà à 30 minutes dès 3 h.
-- 3. Étiquettes de service qui manquent, avec les couleurs de Combo (C2). Les étiquettes déjà là ne sont ni renommées
--    ni retirées (« Chaud », « Pizza », « Floor » restent, des services les portent).
-- 4. Codes SILAE des absences (I7), les mêmes pour les deux établissements comme dans Combo. Le congé payé garde
--    AB-300. Sans code dans Combo, donc toujours hors fichier : événement familial, visite médicale, autre congé.

-- 1. Alertes
update public.etablissement_params p
   set valeur = jsonb_set(p.valeur, '{consecutifs,seuil}', '6'::jsonb), updated_at = now()
  from public.etablissements e
 where e.id = p.etablissement_id and e.nom = 'Bello Mio' and p.cle = 'planning_alertes'
   and p.valeur #>> '{consecutifs,seuil}' = '5';

insert into public.etablissement_params (etablissement_id, cle, valeur)
select e.id, 'planning_alertes', '{
  "amplitude":   {"actif": true, "seuil": 13, "bloquante": false},
  "prevenance":  {"actif": true, "seuil": 7,  "bloquante": false},
  "consecutifs": {"actif": true, "seuil": 8,  "bloquante": false},
  "journee":     {"actif": true, "seuil": 10, "bloquante": false},
  "pause":       {"actif": true, "seuil": 6,  "bloquante": false},
  "repos":       {"actif": true, "seuil": 11, "bloquante": false},
  "partiel":     {"actif": true, "seuil": 10, "bloquante": false},
  "semaine":     {"actif": true, "seuil": 48, "bloquante": false}
}'::jsonb
  from public.etablissements e
 where e.nom = 'Piccola Mia'
on conflict (etablissement_id, cle) do nothing;

-- 2. Pause par défaut
update public.etablissements set pause_auto_creation = false where nom = 'Piccola Mia' and pause_auto_creation is true;

-- 3. Étiquettes manquantes
insert into public.postes (etablissement_id, equipe, nom, couleur, type, actif)
select e.id, v.equipe, v.nom, v.couleur, 'etiquette', true
  from (values
    ('Bello Mio', 'Cuisine', 'Accueil', '#F2E98A'),
    ('Bello Mio', 'Cuisine', 'Chaud (pâtes)', '#FECA75'),
    ('Bello Mio', 'Cuisine', 'Chaud (viande)', '#F8B983'),
    ('Bello Mio', 'Cuisine', 'Formation', '#E9CC8B'),
    ('Bello Mio', 'Cuisine', 'Labo', '#D0DA88'),
    ('Bello Mio', 'Cuisine', 'Pizza (une part)', '#E99984'),
    ('Bello Mio', 'Cuisine', 'Pizza (deux parts)', '#FD8177'),
    ('Bello Mio', 'Salle', 'Accueil', '#F2E98A'),
    ('Bello Mio', 'Salle', 'Bureau', '#87C4F4'),
    ('Bello Mio', 'Salle', 'Formation', '#E9CC8B'),
    ('Bello Mio', 'Salle', 'Froid', '#E1B19D'),
    ('Bello Mio', 'Salle', 'Pizza (deux parts)', '#E19DA0'),
    ('Bello Mio', 'Salle', 'Run F.', '#B3A2FB'),
    ('Bello Mio', 'Salle', 'Run O.', '#CAB9F1'),
    ('Bello Mio', 'Salle', 'Salle M.', '#99B4DA'),
    ('Piccola Mia', 'Shop', 'Bureau', '#AFC5EE'),
    ('Piccola Mia', 'Shop', 'Évènement', '#FECA75'),
    ('Piccola Mia', 'Shop', 'Vente C.', '#8DBDCA'),
    ('Piccola Mia', 'Shop', 'Vente F.', '#94D8AB'),
    ('Piccola Mia', 'Shop', 'Vente O.', '#BBD684')
  ) as v(etablissement, equipe, nom, couleur)
  join public.etablissements e on e.nom = v.etablissement
 where not exists (
   select 1 from public.postes p
    where p.etablissement_id = e.id and p.equipe = v.equipe and p.type = 'etiquette' and lower(p.nom) = lower(v.nom)
 );

-- 4. Codes SILAE des absences (clés : src/lib/planning/absences.ts)
insert into public.etablissement_params (etablissement_id, cle, valeur)
select e.id, 'silae_codes', '{
  "CP": "AB-300",
  "maladie": "AB-100",
  "accident_travail": "AB-120",
  "maternite": "AB-200",
  "paternite": "AB-210",
  "RTT": "AB-310",
  "repos_compensateur": "AB-335",
  "ferie": "AB-301",
  "formation": "AB-410",
  "absence_injustifiee": "AB-630",
  "absence_justifiee": "AB-630",
  "retard": "AB-630",
  "sans_solde": "AB-632"
}'::jsonb
  from public.etablissements e
 where e.nom in ('Bello Mio', 'Piccola Mia')
on conflict (etablissement_id, cle) do nothing;
