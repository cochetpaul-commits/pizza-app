-- Réglages du planning réservés aux administrateurs (19/12/2026) : alertes, pointeuse, position
-- du restaurant et horaires d'ouverture. Les autres clés (shifts favoris, semaines favorites…)
-- restent modifiables par les responsables.
create or replace function public.cle_planning_admin(cle text) returns boolean
language sql immutable as $$
  select cle in ('planning_alertes', 'planning_pointeuse', 'planning_pointage', 'planning_horaires');
$$;
drop policy if exists etab_params_planning_admin_ins on public.etablissement_params;
drop policy if exists etab_params_planning_admin_upd on public.etablissement_params;
drop policy if exists etab_params_planning_admin_del on public.etablissement_params;
create policy etab_params_planning_admin_ins on public.etablissement_params as restrictive for insert to authenticated
  with check (not public.cle_planning_admin(cle) or public.est_admin());
create policy etab_params_planning_admin_upd on public.etablissement_params as restrictive for update to authenticated
  using (not public.cle_planning_admin(cle) or public.est_admin())
  with check (not public.cle_planning_admin(cle) or public.est_admin());
create policy etab_params_planning_admin_del on public.etablissement_params as restrictive for delete to authenticated
  using (not public.cle_planning_admin(cle) or public.est_admin());
