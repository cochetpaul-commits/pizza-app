-- Responsables limités à leurs équipes (20/12/2026).
-- employes.equipes_gerees : null = toutes les équipes de ses établissements (comportement d'avant) ;
-- sinon, la liste des équipes dont ce responsable peut modifier le planning, les absences et les besoins.
-- Seul un administrateur peut changer cette liste. Les administrateurs ne sont jamais limités.
alter table public.employes add column if not exists equipes_gerees text[];
alter table public.employes drop constraint if exists employes_equipes_gerees_non_vide;
alter table public.employes add constraint employes_equipes_gerees_non_vide check (equipes_gerees is null or cardinality(equipes_gerees) > 0);
grant select (equipes_gerees), update (equipes_gerees) on public.employes to authenticated;

create or replace function public.equipes_gerees_moi() returns text[]
language sql stable security definer set search_path = public as $$
  select case when public.est_admin() then null
    else (select array_agg(distinct x) from employes e, unnest(e.equipes_gerees) x where e.auth_user_id = auth.uid()) end;
$$;

-- L'équipe d'une personne se lit comme dans le planning : celle de son métier, sinon la première de sa fiche.
create or replace function public.dans_mes_equipes(p_employe uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.equipes_gerees_moi() is null
      or exists (select 1 from employes e left join postes p on p.id = e.poste_id
                 where e.id = p_employe and coalesce(p.equipe, e.equipes_access[1]) = any(public.equipes_gerees_moi()));
$$;
revoke all on function public.equipes_gerees_moi() from public, anon;
revoke all on function public.dans_mes_equipes(uuid) from public, anon;
grant execute on function public.equipes_gerees_moi() to authenticated;
grant execute on function public.dans_mes_equipes(uuid) to authenticated;

drop policy if exists shifts_equipe_ins on public.shifts;
drop policy if exists shifts_equipe_upd on public.shifts;
drop policy if exists shifts_equipe_del on public.shifts;
create policy shifts_equipe_ins on public.shifts as restrictive for insert to authenticated with check (public.dans_mes_equipes(employe_id));
create policy shifts_equipe_upd on public.shifts as restrictive for update to authenticated using (public.dans_mes_equipes(employe_id)) with check (public.dans_mes_equipes(employe_id));
create policy shifts_equipe_del on public.shifts as restrictive for delete to authenticated using (public.dans_mes_equipes(employe_id));

-- Absences : un salarié garde le droit de poser sa propre demande.
drop policy if exists absences_equipe_ins on public.absences;
drop policy if exists absences_equipe_upd on public.absences;
drop policy if exists absences_equipe_del on public.absences;
create policy absences_equipe_ins on public.absences as restrictive for insert to authenticated
  with check (public.dans_mes_equipes(employe_id) or employe_id = any((select public.mes_employes())::uuid[]));
create policy absences_equipe_upd on public.absences as restrictive for update to authenticated using (public.dans_mes_equipes(employe_id)) with check (public.dans_mes_equipes(employe_id));
create policy absences_equipe_del on public.absences as restrictive for delete to authenticated using (public.dans_mes_equipes(employe_id));

drop policy if exists shifts_a_pourvoir_equipe_ins on public.shifts_a_pourvoir;
drop policy if exists shifts_a_pourvoir_equipe_upd on public.shifts_a_pourvoir;
drop policy if exists shifts_a_pourvoir_equipe_del on public.shifts_a_pourvoir;
create policy shifts_a_pourvoir_equipe_ins on public.shifts_a_pourvoir as restrictive for insert to authenticated
  with check (public.equipes_gerees_moi() is null or equipe = any(public.equipes_gerees_moi()));
create policy shifts_a_pourvoir_equipe_upd on public.shifts_a_pourvoir as restrictive for update to authenticated
  using (public.equipes_gerees_moi() is null or equipe = any(public.equipes_gerees_moi()))
  with check (public.equipes_gerees_moi() is null or equipe = any(public.equipes_gerees_moi()));
create policy shifts_a_pourvoir_equipe_del on public.shifts_a_pourvoir as restrictive for delete to authenticated
  using (public.equipes_gerees_moi() is null or equipe = any(public.equipes_gerees_moi()));

-- La liste des équipes gérées est réservée aux administrateurs, comme le rôle et l'équipe.
create or replace function public.employes_garde_modification() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare
  reserve_admin text[] := array[
    'role', 'custom_permissions', 'auth_user_id', 'etablissement_id', 'etablissements_ids', 'equipes_access', 'equipes_gerees',
    'numero_secu', 'iban', 'bic', 'titulaire_compte', 'adresse', 'code_postal', 'ville',
    'date_naissance', 'lieu_naissance', 'departement_naissance', 'nationalite',
    'situation_familiale', 'nb_personnes_charge', 'handicap', 'type_handicap',
    'travailleur_etranger', 'autorisation_travail_type', 'autorisation_travail_numero', 'autorisation_travail_fin',
    'visite_renforcee', 'note', 'motif_sortie'];
  permis_equipier text[] := array['tel_mobile', 'email', 'disponibilites', 'avatar_url'];
  avant jsonb; apres jsonb; champ text;
begin
  if auth.uid() is null or public.est_admin() then return new; end if;
  if tg_op = 'INSERT' then
    if coalesce(new.role, 'employe') not in ('employe', 'equipier')
       or coalesce(new.custom_permissions, '{}'::jsonb) <> '{}'::jsonb
       or new.auth_user_id is not null
       or new.equipes_gerees is not null then
      raise exception 'Rôle, droits et lien de compte : réservés aux admins' using errcode = '42501';
    end if;
    return new;
  end if;
  avant := to_jsonb(old); apres := to_jsonb(new);
  for champ in select jsonb_object_keys(apres) loop
    if (avant->champ) is distinct from (apres->champ) then
      if champ = any(reserve_admin) then
        raise exception 'Modification réservée aux admins : « % »', champ using errcode = '42501';
      end if;
      if not public.est_manager_etab(old.etablissement_id) and champ <> all(permis_equipier) then
        raise exception 'Modification non autorisée : « % »', champ using errcode = '42501';
      end if;
    end if;
  end loop;
  return new;
end $function$;
