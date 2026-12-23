-- Copie de secours des absences retirées ou raccourcies (23/12/2026) : les congés de Noël existaient deux
-- fois (anciennes recopies Combo du 17/11 et du 02/12, puis recopie du 21/12). Aucune lecture depuis l'appli.
create table if not exists public.absences_archives (like public.absences, archive_le timestamptz not null default now(), motif_archive text);
alter table public.absences_archives enable row level security;
revoke all on public.absences_archives from anon, authenticated;
