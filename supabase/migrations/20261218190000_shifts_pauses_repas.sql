-- Pauses horodatées et repas par nature sur un shift (18/12/2026).
alter table public.shifts add column if not exists pauses jsonb not null default '[]'::jsonb;
alter table public.shifts add column if not exists repas text[] not null default '{}'::text[];
comment on column public.shifts.pauses is 'Pauses horodatées du shift : [{"debut":"11:30","fin":"12:00"}]. pause_minutes en reste le total.';
comment on column public.shifts.repas is 'Repas du shift, un code de nature par repas : AN (avantage en nature), IR (indemnité repas), TR (titre-restaurant), PP (prime de panier).';
