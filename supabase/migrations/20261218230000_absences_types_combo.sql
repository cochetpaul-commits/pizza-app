-- Motifs d'absence alignés sur ceux de Combo (18/12/2026) : absence justifiée, paternité, visite médicale, retard.
alter table public.absences drop constraint if exists absences_type_check;
alter table public.absences add constraint absences_type_check check (type = any (array['CP','RTT','maladie','sans_solde','conge_special','absence_injustifiee','absence_justifiee','ferie','repos_compensateur','formation','evenement_familial','accident_travail','maternite','paternite','visite_medicale','retard']));
-- Absences Combo importées avant la correction du 18/12 : elles étaient toutes rangées en « Autre congé »
update public.absences set type = case note when 'Combo (formation)' then 'formation' when 'Combo (compensatory_rest)' then 'repos_compensateur' when 'Combo (unjustified)' then 'absence_injustifiee' when 'Combo (justified)' then 'absence_justifiee' else type end
where source = 'combo' and type = 'conge_special' and note in ('Combo (formation)', 'Combo (compensatory_rest)', 'Combo (unjustified)', 'Combo (justified)');
