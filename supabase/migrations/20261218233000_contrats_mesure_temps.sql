-- Mesure du temps du contrat (18/12/2026) : en heures (par défaut) ou au forfait jour.
-- Un forfait jour n'a pas de compteur d'heures dans le planning ni d'heures supplémentaires en paie.
alter table public.contrats add column if not exists mesure_temps text not null default 'heures' check (mesure_temps in ('heures','forfait_jour'));
grant select (mesure_temps) on public.contrats to authenticated;
