-- Pesée après cuisson, facultative (24/12/2026). PRÉPARÉE, À N'APPLIQUER QU'AVEC L'ACCORD DE PAUL.
-- Le poids retenu reste kitchen_recipes.cooked_weight_g. Ces colonnes gardent la trace de la pesée validée :
-- ce qui a été pesé, quand, et le poids de la fiche juste avant, pour pouvoir le remettre si la pesée est retirée.
-- Aucune donnée existante n'est modifiée.
alter table public.kitchen_recipes
  add column if not exists pesee_depart_g numeric,
  add column if not exists pesee_obtenu_g numeric,
  add column if not exists pesee_le timestamptz,
  add column if not exists pesee_poids_avant_g numeric;
