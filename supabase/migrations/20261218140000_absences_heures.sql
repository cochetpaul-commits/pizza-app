-- Heures comptées d'une absence dans le compteur du planning (18/12/2026).
-- NULL = calcul automatique : contrat / jours travaillés par jour d'absence ouvré.
-- Une valeur saisie remplace ce calcul (ajustement, par exemple pour solder des heures supplémentaires).
alter table public.absences add column if not exists heures numeric check (heures is null or (heures >= 0 and heures <= 400));
comment on column public.absences.heures is 'Heures comptées pour cette absence dans le compteur du planning. NULL = calcul automatique (contrat / jours travaillés par jour d''absence).';
