-- Badgeuse (18/12/2026) : journal des pointages. Écrit seulement par le serveur (service role) ;
-- les heures retenues sont sur shifts.heures_reelles_*, que le responsable valide ensuite.
create table if not exists public.pointages (
  id uuid primary key default gen_random_uuid(),
  employe_id uuid not null references public.employes(id) on delete cascade,
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  shift_id uuid references public.shifts(id) on delete set null,
  type text not null check (type in ('arrivee','depart')),
  horodatage timestamptz not null default now(),
  source text not null default 'tablette' check (source in ('tablette','telephone','responsable')),
  latitude double precision,
  longitude double precision,
  created_at timestamptz not null default now()
);
create index if not exists pointages_employe_jour on public.pointages (employe_id, horodatage desc);
create index if not exists pointages_shift on public.pointages (shift_id);
alter table public.pointages enable row level security;
drop policy if exists pointages_lecture on public.pointages;
create policy pointages_lecture on public.pointages for select to authenticated
  using (etablissement_id = any ((select etabs_manager())::uuid[]) or employe_id = any ((select mes_employes())::uuid[]));
