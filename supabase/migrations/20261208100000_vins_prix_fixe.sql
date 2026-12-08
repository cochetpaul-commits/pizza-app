-- Grille de tarification des vins (08/12/2026) : prix fixés à la main, qui priment sur le prix conseillé par la grille.
-- Même forme que vins.prix : { b: bouteille, v: verre, d: pichet 50 cl, m: magnum }.
alter table public.vins add column if not exists prix_fixe jsonb;
comment on column public.vins.prix_fixe is 'Prix fixés à la main (hors grille) : { b, v, d, m } ; priment sur le prix conseillé';

-- Exceptions de la carte Hiver 27 : champagnes (prix conservés), grands vins, Vin Santo au verre de 8 cl
update public.vins set prix_fixe = '{"b":65,"m":110}'::jsonb where nom = 'Champagne Cuvée du Manoir Le Gallais' and prix_fixe is null;
update public.vins set prix_fixe = '{"b":68,"m":120}'::jsonb where nom = 'Champagne Cuvée des Cèdres Le Gallais' and prix_fixe is null;
update public.vins set prix_fixe = '{"b":95,"m":150}'::jsonb where nom = 'Champagne Louis Roederer Collection 243' and prix_fixe is null;
update public.vins set prix_fixe = '{"b":85}'::jsonb where nom in ('Champagne Le Poète rosé Le Gallais', 'Champagne La Pavillonne Le Gallais') and prix_fixe is null;
update public.vins set prix_fixe = '{"b":100}'::jsonb where nom = 'Champagne Jacquesson Cuvée 745' and prix_fixe is null;
update public.vins set prix_fixe = '{"b":170}'::jsonb where nom = 'Champagne Amour de Deutz' and prix_fixe is null;
update public.vins set prix_fixe = '{"b":298}'::jsonb where nom = 'Solaia Antinori' and prix_fixe is null;
update public.vins set prix_fixe = '{"b":236}'::jsonb where nom = 'Ornellaia Bolgheri Superiore' and prix_fixe is null;
update public.vins set prix_fixe = '{"v":11}'::jsonb where nom = 'Vin Santo San Donato' and prix_fixe is null;
