-- Services à pourvoir (19/12/2026) : un besoin posé sur le planning sans personne. Le responsable l'attribue
-- ensuite : il devient alors un shift ordinaire (brouillon) et la ligne à pourvoir est supprimée.
create table if not exists public.shifts_a_pourvoir (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  date date not null,
  heure_debut time not null,
  heure_fin time not null,
  pause_minutes integer not null default 0 check (pause_minutes between 0 and 240),
  equipe text,
  poste_id uuid references public.postes(id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  constraint shifts_a_pourvoir_heures check (heure_debut <> heure_fin)
);
create index if not exists shifts_a_pourvoir_etab_date on public.shifts_a_pourvoir (etablissement_id, date);
alter table public.shifts_a_pourvoir enable row level security;
drop policy if exists shifts_a_pourvoir_responsables on public.shifts_a_pourvoir;
create policy shifts_a_pourvoir_responsables on public.shifts_a_pourvoir for all to authenticated
  using (etablissement_id = any ((select etabs_manager())::uuid[]))
  with check (etablissement_id = any ((select etabs_manager())::uuid[]));
revoke all on public.shifts_a_pourvoir from anon;
revoke all on public.shifts_a_pourvoir from authenticated;
grant select, insert, update, delete on public.shifts_a_pourvoir to authenticated;
