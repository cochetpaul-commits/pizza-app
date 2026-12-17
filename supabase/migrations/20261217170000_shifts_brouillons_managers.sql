-- Planning (étape 1, 17/12/2026) : un shift en brouillon n'est lisible que par les responsables.
-- Les autres comptes de l'établissement ne lisent que les shifts publiés ou validés.
drop policy if exists shifts_lecture on public.shifts;
create policy shifts_lecture on public.shifts for select using (
  etablissement_id = any ((select public.etabs_manager())::uuid[])
  or (statut <> 'brouillon' and etablissement_id = any ((select public.etabs_acces())::uuid[]))
);
create index if not exists shifts_etab_date_idx on public.shifts (etablissement_id, date);
