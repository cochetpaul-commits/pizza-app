-- Fin de période d'essai d'un contrat (23/12/2026), pour les échéances de la page Équipe.
alter table public.contrats add column if not exists date_fin_essai date;
grant select (date_fin_essai) on public.contrats to authenticated;
