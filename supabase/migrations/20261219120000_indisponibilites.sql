-- Indisponibilités des salariés (19/12/2026) : chaque salarié indique quand il ne peut pas travailler,
-- chaque semaine le même jour ou à une date précise, toute la journée ou sur une plage horaire.
-- Le planning les signale au responsable ; elles ne bloquent rien.
create table if not exists public.indisponibilites (
  id uuid primary key default gen_random_uuid(),
  employe_id uuid not null references public.employes(id) on delete cascade,
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  jour_semaine smallint check (jour_semaine between 0 and 6),
  date date,
  heure_debut time,
  heure_fin time,
  note text,
  created_at timestamptz not null default now(),
  constraint indisponibilites_quand check ((jour_semaine is null) <> (date is null)),
  constraint indisponibilites_heures check ((heure_debut is null) = (heure_fin is null))
);
create index if not exists indisponibilites_etab on public.indisponibilites (etablissement_id);
create index if not exists indisponibilites_employe on public.indisponibilites (employe_id);
alter table public.indisponibilites enable row level security;
drop policy if exists indisponibilites_lecture on public.indisponibilites;
create policy indisponibilites_lecture on public.indisponibilites for select to authenticated
  using (etablissement_id = any ((select etabs_manager())::uuid[]) or employe_id = any ((select mes_employes())::uuid[]));
drop policy if exists indisponibilites_creation on public.indisponibilites;
create policy indisponibilites_creation on public.indisponibilites for insert to authenticated
  with check (etablissement_id = any ((select etabs_manager())::uuid[]) or employe_id = any ((select mes_employes())::uuid[]));
drop policy if exists indisponibilites_suppression on public.indisponibilites;
create policy indisponibilites_suppression on public.indisponibilites for delete to authenticated
  using (etablissement_id = any ((select etabs_manager())::uuid[]) or employe_id = any ((select mes_employes())::uuid[]));
revoke all on public.indisponibilites from anon;
revoke all on public.indisponibilites from authenticated;
grant select, insert, delete on public.indisponibilites to authenticated;
