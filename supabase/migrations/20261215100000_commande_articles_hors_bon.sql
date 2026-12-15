-- Articles retirés du bon de commande sans supprimer la fiche ni le colisage (15/12/2026).
-- Le bon de commande simplifié ignore les lignes hors_bon = true ; l'inventaire et les factures gardent le colisage.
alter table public.commande_articles add column if not exists hors_bon boolean not null default false;
comment on column public.commande_articles.hors_bon is 'Article retiré du bon de commande (le colisage reste connu pour l''inventaire et les factures)';

-- Données appliquées le même jour, d'après les listes surlignées par Paul (Bello Mio) :
--   Mael : 116 articles passés hors_bon, 114 restent (dont SAUGE FRANCE 100 G et « Vin rouge piquette », absents du scan, laissés tels quels).
--   Pomona Terreazur : 46 articles passés hors_bon, 21 restent, plus 3 fiches créées (PATATE DOUCE, BUTTERNUT, TOMATE CERISE « (POMONA) », au kilo).
--   CITRON JAUNE (COLIS ~6 KG) et COURGETTE (COLIS 5 KG) de Pomona se commandent au kilo (avant : colis de 6 kg et de 5 kg).
-- Pour remettre un article : update commande_articles set hors_bon = false where id = '…';
