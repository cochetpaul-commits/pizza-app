-- Retour arrière de 20261229100000_commande_articles_remis_sur_le_bon.sql
-- Retire de nouveau du bon de commande simplifié de Maël (Bello Mio) les trois articles remis le 25/12/2026.
-- Les fiches, le colisage et les commandes déjà passées ne sont pas touchés. Sauvegarde avant.
begin;
update public.commande_articles
  set hors_bon = true, updated_at = now()
  where id in (
    '58a1694d-530d-42cd-9686-d29f67e632db', -- CHOU BROCOLI ESPAGNE C1 TRES GROS 2
    '0d1377c3-3e89-4808-80da-c12998cd6fef', -- POIS GOURMAND 250 G
    'cc85e213-e426-47c2-8274-10742e3d1961'  -- JAMBON ROTI AUX HERBES (entier)
  );
commit;
