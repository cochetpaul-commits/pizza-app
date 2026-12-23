-- Pesée après cuisson (23/12/2026) : trace de la pesée faite en cuisine. PRÉPARÉE, À N'APPLIQUER QU'AVEC L'ACCORD DE PAUL.
-- Le poids retenu pour la recette reste kitchen_recipes.cooked_weight_g (déjà utilisé par le coût au kilo).
-- Ces colonnes gardent ce qui a réellement été pesé (quantité crue mise en œuvre, poids obtenu), par qui et quand.
alter table public.kitchen_recipes
  add column if not exists pesee_depart_g numeric,
  add column if not exists pesee_obtenu_g numeric,
  add column if not exists pesee_le timestamptz,
  add column if not exists pesee_par text;
