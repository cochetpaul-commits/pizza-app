-- Accords mets et vins retirés de la Cave au changement de carte (17/12/2026) : gardés ici pour pouvoir les remettre.
create table if not exists public.vins_accords_archives (like public.vins_accords, archive_le timestamptz not null default now());
alter table public.vins_accords_archives enable row level security;
