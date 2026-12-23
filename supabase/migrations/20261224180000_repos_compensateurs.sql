-- Compteur de repos compensateur (24/12/2026) : un journal de mouvements par salarié.
--   initial    : solde repris de Combo, à une date
--   acquis     : heures supplémentaires d'une période de paie mises en repos au lieu d'être payées
--   correction : ajustement à la main, en plus ou en moins
-- Le repos pris n'est pas écrit ici : ce sont les absences « repos compensateur » validées.
-- Lecture : le salarié voit ses lignes, le responsable celles de ses établissements.
-- Écriture : par le serveur seulement (/api/planning/repos et /api/rh/export-paie).
create table if not exists public.repos_compensateurs (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  employe_id uuid not null references public.employes(id) on delete cascade,
  nature text not null check (nature in ('initial', 'acquis', 'correction')),
  heures numeric(7,2) not null,
  date_effet date not null,
  periode_du date,
  periode_au date,
  detail jsonb,
  note text,
  cree_par uuid,
  created_at timestamptz not null default now(),
  constraint repos_compensateurs_periode check ((nature = 'acquis') = (periode_du is not null and periode_au is not null)),
  constraint repos_compensateurs_acquis_positif check (nature <> 'acquis' or heures > 0)
);
-- Une seule ligne « acquis » par salarié et par période de paie
create unique index if not exists repos_compensateurs_unique on public.repos_compensateurs (employe_id, etablissement_id, nature, periode_du, periode_au);
create index if not exists repos_compensateurs_etab on public.repos_compensateurs (etablissement_id);
alter table public.repos_compensateurs enable row level security;
drop policy if exists repos_compensateurs_lecture on public.repos_compensateurs;
create policy repos_compensateurs_lecture on public.repos_compensateurs for select to authenticated
  using (etablissement_id = any ((select etabs_manager())::uuid[]) or employe_id = any ((select mes_employes())::uuid[]));
revoke all on public.repos_compensateurs from anon;
revoke all on public.repos_compensateurs from authenticated;
grant select on public.repos_compensateurs to authenticated;
