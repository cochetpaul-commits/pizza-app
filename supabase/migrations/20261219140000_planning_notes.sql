-- Notes du jour du planning (19/12/2026) : une note par établissement et par jour, écrite par les responsables.
-- Les salariés la lisent dans « Mon planning », servie par le serveur.
create table if not exists public.planning_notes (
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  date date not null,
  texte text not null check (char_length(texte) between 1 and 300),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (etablissement_id, date)
);
alter table public.planning_notes enable row level security;
drop policy if exists planning_notes_responsables on public.planning_notes;
create policy planning_notes_responsables on public.planning_notes for all to authenticated
  using (etablissement_id = any ((select etabs_manager())::uuid[]))
  with check (etablissement_id = any ((select etabs_manager())::uuid[]));
revoke all on public.planning_notes from anon;
revoke all on public.planning_notes from authenticated;
grant select, insert, update, delete on public.planning_notes to authenticated;
