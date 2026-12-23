-- Recopie du planning Combo dans le planning de l'appli (18/12/2026), le temps de comparer les deux avant la bascule.
-- source = 'combo' : shift recopié (jamais créé ni modifié durablement à la main) ; combo_id = identifiant du shift dans Combo.
alter table public.shifts add column if not exists source text not null default 'app' check (source in ('app','combo'));
alter table public.shifts add column if not exists combo_id text;
create unique index if not exists shifts_combo_id_key on public.shifts (combo_id) where combo_id is not null;
comment on column public.shifts.source is 'app = créé dans le planning de l''appli ; combo = recopié de Combo (période de comparaison avant la bascule).';
