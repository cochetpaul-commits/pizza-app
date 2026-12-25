-- Retour arrière de 20261229100000_planning_reglages_audit_combo.sql : remet les réglages du planning comme ils
-- étaient le 25/12/2026 (relevés en lecture seule ce jour-là).
-- À lancer seulement si ces réglages n'ont pas été retouchés à la main depuis : il écrase ce qu'on y aurait changé.
-- Une étiquette ajoutée par le script et déjà portée par un service n'est pas supprimée, seulement masquée
-- (actif = false) : aucun service n'est touché.

begin;

-- 1. Alertes : Bello Mio revient à 5 jours d'affilée, Piccola Mia n'a plus de réglage enregistré (valeurs par défaut)
update public.etablissement_params p
   set valeur = jsonb_set(p.valeur, '{consecutifs,seuil}', '5'::jsonb), updated_at = now()
  from public.etablissements e
 where e.id = p.etablissement_id and e.nom = 'Bello Mio' and p.cle = 'planning_alertes';

delete from public.etablissement_params p using public.etablissements e
 where e.id = p.etablissement_id and e.nom = 'Piccola Mia' and p.cle = 'planning_alertes';

-- 2. Pause par défaut de Piccola Mia : de nouveau proposée
update public.etablissements set pause_auto_creation = true where nom = 'Piccola Mia';

-- 3. Étiquettes ajoutées : masquées si un service ou un besoin les porte, supprimées sinon
create temporary table etiquettes_ajoutees on commit drop as
select p.id
  from public.postes p
  join public.etablissements e on e.id = p.etablissement_id
  join (values
    ('Bello Mio', 'Cuisine', 'Accueil'), ('Bello Mio', 'Cuisine', 'Chaud (pâtes)'), ('Bello Mio', 'Cuisine', 'Chaud (viande)'),
    ('Bello Mio', 'Cuisine', 'Formation'), ('Bello Mio', 'Cuisine', 'Labo'), ('Bello Mio', 'Cuisine', 'Pizza (une part)'),
    ('Bello Mio', 'Cuisine', 'Pizza (deux parts)'),
    ('Bello Mio', 'Salle', 'Accueil'), ('Bello Mio', 'Salle', 'Bureau'), ('Bello Mio', 'Salle', 'Formation'),
    ('Bello Mio', 'Salle', 'Froid'), ('Bello Mio', 'Salle', 'Pizza (deux parts)'), ('Bello Mio', 'Salle', 'Run F.'),
    ('Bello Mio', 'Salle', 'Run O.'), ('Bello Mio', 'Salle', 'Salle M.'),
    ('Piccola Mia', 'Shop', 'Bureau'), ('Piccola Mia', 'Shop', 'Évènement'), ('Piccola Mia', 'Shop', 'Vente C.'),
    ('Piccola Mia', 'Shop', 'Vente F.'), ('Piccola Mia', 'Shop', 'Vente O.')
  ) as v(etablissement, equipe, nom) on v.etablissement = e.nom and v.equipe = p.equipe and v.nom = p.nom
 where p.type = 'etiquette';

update public.postes p set actif = false
 where p.id in (select id from etiquettes_ajoutees)
   and (exists (select 1 from public.shifts s where s.poste_id = p.id)
     or exists (select 1 from public.shifts_a_pourvoir a where a.poste_id = p.id)
     or exists (select 1 from public.employes m where m.poste_id = p.id));

delete from public.postes p
 where p.id in (select id from etiquettes_ajoutees)
   and not exists (select 1 from public.shifts s where s.poste_id = p.id)
   and not exists (select 1 from public.shifts_a_pourvoir a where a.poste_id = p.id)
   and not exists (select 1 from public.employes m where m.poste_id = p.id);

-- 4. Codes SILAE : plus de réglage enregistré, seul le congé payé garde son code par défaut (AB-300)
delete from public.etablissement_params p using public.etablissements e
 where e.id = p.etablissement_id and e.nom in ('Bello Mio', 'Piccola Mia') and p.cle = 'silae_codes';

commit;
