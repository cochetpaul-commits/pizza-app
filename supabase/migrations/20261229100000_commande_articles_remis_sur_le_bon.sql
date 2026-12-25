-- Bon de commande simplifié de Maël, Bello Mio : trois articles retirés au tri du 15/12/2026 et rachetés sur la
-- facture du 18/12/2026 sont remis sur le bon (demande de Paul du 25/12/2026). Données seulement, aucune structure.
--   CHOU BROCOLI ESPAGNE C1 TRES GROS 2 (ART2544), POIS GOURMAND 250 G (ART2617), JAMBON ROTI AUX HERBES (ART1048, pièce entière ;
--   le demi, ART1810, est déjà sur le bon).
-- Le jambon cru de Parme 24 mois (ART0880) n'est pas touché : sa fiche « JAMBON CRU DE PARME 24 MOIS » est déjà sur le bon ;
-- c'est son doublon « PIECES X 1 … » qui est hors bon, et il le reste.
-- Appliqué dans la vraie base le 25/12/2026, après la sauvegarde lancée par Paul (3 lignes modifiées).
-- Sauvegarde avant. Retour arrière : supabase/retour-arriere/20261229100000_commande_articles_remis_sur_le_bon_RETOUR.sql
begin;
update public.commande_articles
  set hors_bon = false, updated_at = now()
  where hors_bon = true
    and id in (
      '58a1694d-530d-42cd-9686-d29f67e632db', -- CHOU BROCOLI ESPAGNE C1 TRES GROS 2
      '0d1377c3-3e89-4808-80da-c12998cd6fef', -- POIS GOURMAND 250 G
      'cc85e213-e426-47c2-8274-10742e3d1961'  -- JAMBON ROTI AUX HERBES (entier)
    );
commit;
