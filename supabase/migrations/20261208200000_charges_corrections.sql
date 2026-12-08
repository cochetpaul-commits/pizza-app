-- Page Charges (08/12/2026) : montant retenu à la main pour un poste et un mois, quand Pennylane est incomplet ou
-- irrégulier (loyer absent un mois, direction versée par à-coups, facture rangée dans le mauvais mois).
-- Le montant corrigé remplace celui de Pennylane dans Résultat, Objectifs et la vue d'ensemble ; Pennylane n'est pas modifié.
create table if not exists public.charges_corrections (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  mois date not null,
  poste text not null,
  montant_ht numeric not null,
  note text,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  unique (etablissement_id, mois, poste)
);
alter table public.charges_corrections enable row level security;
comment on table public.charges_corrections is 'Montant HT retenu à la main pour un poste de charges et un mois (remplace Pennylane dans les calculs)';
