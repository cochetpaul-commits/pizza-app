-- RETOUR ARRIÈRE de 20261223230000_pesee_cuisson.sql. Les poids cuits déjà saisis (cooked_weight_g) ne sont pas touchés.
alter table public.kitchen_recipes
  drop column if exists pesee_depart_g,
  drop column if exists pesee_obtenu_g,
  drop column if exists pesee_le,
  drop column if exists pesee_par;
