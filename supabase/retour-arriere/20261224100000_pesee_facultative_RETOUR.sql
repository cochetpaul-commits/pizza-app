-- Retour arrière de 20261224100000_pesee_facultative.sql : retire les quatre colonnes de trace (le poids retenu, cooked_weight_g, n'est pas touché).
alter table public.kitchen_recipes
  drop column if exists pesee_depart_g,
  drop column if exists pesee_obtenu_g,
  drop column if exists pesee_le,
  drop column if exists pesee_poids_avant_g;
