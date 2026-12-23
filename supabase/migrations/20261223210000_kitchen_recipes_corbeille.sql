-- Corbeille des fiches techniques : fichier manquant, ajouté le 23/12/2026.
-- La table, la fonction et le déclencheur existent déjà en production (créés en direct en décembre 2026) ;
-- ce fichier les décrit tels qu'ils sont, pour que le dépôt soit complet. Tout est écrit pour pouvoir être rejoué.
create table if not exists public.kitchen_recipes_corbeille (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null,
  supprime_le timestamptz not null default now(),
  supprime_par text,
  recette jsonb not null,
  lignes jsonb not null default '[]'::jsonb
);
comment on table public.kitchen_recipes_corbeille is 'Copie de toute fiche technique supprimée (avec ses lignes) — filet de sécurité, plan Supabase sans sauvegarde. Restauration : insert depuis recette/lignes.';
alter table public.kitchen_recipes_corbeille enable row level security;

create or replace function public.kitchen_recipes_vers_corbeille()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare qui text;
begin
  begin
    qui := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email', current_user);
  exception when others then qui := current_user;
  end;
  insert into public.kitchen_recipes_corbeille (recipe_id, supprime_par, recette, lignes)
  values (old.id, qui, to_jsonb(old),
          coalesce((select jsonb_agg(to_jsonb(l)) from public.kitchen_recipe_lines l where l.recipe_id = old.id), '[]'::jsonb));
  return old;
end $function$;

drop trigger if exists trg_kitchen_recipes_corbeille on public.kitchen_recipes;
create trigger trg_kitchen_recipes_corbeille before delete on public.kitchen_recipes
  for each row execute function public.kitchen_recipes_vers_corbeille();
