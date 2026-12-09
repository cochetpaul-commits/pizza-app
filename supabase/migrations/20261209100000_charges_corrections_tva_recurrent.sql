-- Charges fixées à la main : taux de TVA de la saisie (pour réafficher le TTC), montant valable tous les mois
-- à partir du mois de la correction, et mois de fin de cette répétition.
alter table public.charges_corrections
  add column if not exists taux_tva numeric,
  add column if not exists recurrent boolean not null default false,
  add column if not exists jusqua date;
