-- Journal d'activité (18/12/2026) : qui a fait quoi sur le planning, les absences et les contrats.
-- Alimenté par des déclencheurs, donc aucune écriture n'y échappe. Seules les actions d'une personne connectée
-- sont tracées : les recopies automatiques (Combo, tâches de nuit) n'ont pas d'auteur et ne sont pas journalisées.
-- Aucun salaire n'y est écrit : pour un contrat, seul le nom des champs modifiés est gardé.
create table if not exists public.journal_activite (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid references public.etablissements(id) on delete cascade,
  acteur_id uuid,
  acteur_nom text,
  domaine text not null check (domaine in ('planning','absence','contrat','publication')),
  action text not null,
  employe_id uuid,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists journal_activite_etab_date on public.journal_activite (etablissement_id, created_at desc);
alter table public.journal_activite enable row level security;
drop policy if exists journal_lecture on public.journal_activite;
create policy journal_lecture on public.journal_activite for select to authenticated
  using (etablissement_id = any ((select etabs_manager())::uuid[]));
revoke insert, update, delete on public.journal_activite from authenticated, anon;

create or replace function public.journal_ecrire(p_etab uuid, p_domaine text, p_action text, p_employe uuid, p_detail jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into journal_activite (etablissement_id, acteur_id, acteur_nom, domaine, action, employe_id, detail)
  values (p_etab, auth.uid(), (select display_name from profiles where id = auth.uid()), p_domaine, p_action, p_employe, coalesce(p_detail, '{}'::jsonb));
end $$;
revoke execute on function public.journal_ecrire(uuid, text, text, uuid, jsonb) from public, anon, authenticated;

create or replace function public.journal_shifts() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  avant jsonb; apres jsonb; v_action text;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op <> 'INSERT' then avant := jsonb_build_object('date', old.date, 'debut', old.heure_debut, 'fin', old.heure_fin, 'pause', old.pause_minutes, 'reel_debut', old.heures_reelles_debut, 'reel_fin', old.heures_reelles_fin, 'reel_pause', old.pause_reelle_minutes); end if;
  if tg_op <> 'DELETE' then apres := jsonb_build_object('date', new.date, 'debut', new.heure_debut, 'fin', new.heure_fin, 'pause', new.pause_minutes, 'reel_debut', new.heures_reelles_debut, 'reel_fin', new.heures_reelles_fin, 'reel_pause', new.pause_reelle_minutes); end if;
  if tg_op = 'DELETE' then
    if old.statut = 'brouillon' then return old; end if;
    perform journal_ecrire(old.etablissement_id, 'planning', 'service_supprime', old.employe_id, jsonb_build_object('avant', avant, 'statut', old.statut));
    return old;
  elsif tg_op = 'UPDATE' then
    if new.statut = 'validé' and old.statut is distinct from 'validé' then v_action := 'service_valide';
    elsif old.statut = 'validé' and new.statut is distinct from 'validé' then v_action := 'service_devalide';
    elsif old.statut = 'validé' and avant is distinct from apres then v_action := 'service_valide_corrige';
    elsif old.statut = 'publié' and (old.date, old.heure_debut, old.heure_fin, old.employe_id, coalesce(old.pause_minutes, 0)) is distinct from (new.date, new.heure_debut, new.heure_fin, new.employe_id, coalesce(new.pause_minutes, 0)) then v_action := 'service_publie_modifie';
    else return new; end if;
    perform journal_ecrire(new.etablissement_id, 'planning', v_action, new.employe_id, jsonb_build_object('avant', avant, 'apres', apres));
  end if;
  return new;
end $$;
drop trigger if exists journal_shifts on public.shifts;
create trigger journal_shifts after update or delete on public.shifts for each row execute function public.journal_shifts();

create or replace function public.journal_absences() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_action text; r record; avant jsonb; apres jsonb;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op <> 'INSERT' then avant := jsonb_build_object('type', old.type, 'du', old.date_debut, 'au', old.date_fin, 'heures', old.heures, 'statut', old.statut); end if;
  if tg_op <> 'DELETE' then apres := jsonb_build_object('type', new.type, 'du', new.date_debut, 'au', new.date_fin, 'heures', new.heures, 'statut', new.statut); end if;
  if tg_op = 'INSERT' then v_action := case when new.statut = 'valide' then 'absence_creee' else 'absence_demandee' end;
  elsif tg_op = 'DELETE' then v_action := 'absence_supprimee';
  elsif old.statut is distinct from new.statut then v_action := case new.statut when 'valide' then 'absence_validee' when 'refuse' then 'absence_refusee' else 'absence_modifiee' end;
  elsif avant is distinct from apres then v_action := 'absence_modifiee';
  else return new; end if;
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  perform journal_ecrire(r.etablissement_id, 'absence', v_action, r.employe_id, jsonb_strip_nulls(jsonb_build_object('avant', avant, 'apres', apres)));
  return r;
end $$;
drop trigger if exists journal_absences on public.absences;
create trigger journal_absences after insert or update or delete on public.absences for each row execute function public.journal_absences();

create or replace function public.journal_contrats() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record; champs text[]; v_etab uuid;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if tg_op = 'UPDATE' then
    select array_agg(a.key order by a.key) into champs from jsonb_each(to_jsonb(new)) a join jsonb_each(to_jsonb(old)) b on a.key = b.key where a.value is distinct from b.value;
    if champs is null then return new; end if;
  end if;
  select etablissement_id into v_etab from employes where id = r.employe_id;
  perform journal_ecrire(v_etab, 'contrat', case tg_op when 'INSERT' then 'contrat_cree' when 'DELETE' then 'contrat_supprime' else 'contrat_modifie' end, r.employe_id,
    jsonb_strip_nulls(jsonb_build_object('type', r.type, 'champs', to_jsonb(champs))));
  return r;
end $$;
drop trigger if exists journal_contrats on public.contrats;
create trigger journal_contrats after insert or update or delete on public.contrats for each row execute function public.journal_contrats();
