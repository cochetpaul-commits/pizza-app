-- Échange de services entre salariés (22/12/2026). Un salarié propose un de ses services publiés à un collègue,
-- seul (il le cède) ou contre un service de ce collègue (ils échangent). Le collègue accepte, puis un responsable
-- valide : c'est seulement là que les services changent de personne. Tout passe par le serveur
-- (/api/planning/echanges) : aucun accès direct depuis le navigateur.
create table if not exists public.echanges_shifts (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  shift_id uuid not null references public.shifts(id) on delete cascade,
  demandeur_id uuid not null references public.employes(id) on delete cascade,
  cible_id uuid not null references public.employes(id) on delete cascade,
  shift_retour_id uuid references public.shifts(id) on delete cascade,
  message text check (message is null or char_length(message) <= 200),
  statut text not null default 'propose' check (statut in ('propose','accepte','valide','refuse','annule')),
  refuse_par text check (refuse_par is null or refuse_par in ('collegue','responsable')),
  motif text check (motif is null or char_length(motif) <= 200),
  created_at timestamptz not null default now(),
  repondu_le timestamptz,
  decide_par_nom text,
  decide_le timestamptz,
  constraint echanges_personnes_distinctes check (demandeur_id <> cible_id)
);
create index if not exists echanges_shifts_etab_statut on public.echanges_shifts (etablissement_id, statut);
create index if not exists echanges_shifts_demandeur on public.echanges_shifts (demandeur_id);
create index if not exists echanges_shifts_cible on public.echanges_shifts (cible_id);
-- Un service ne peut porter qu'une demande en cours à la fois
create unique index if not exists echanges_shifts_un_en_cours on public.echanges_shifts (shift_id) where statut in ('propose','accepte');
alter table public.echanges_shifts enable row level security;
revoke all on public.echanges_shifts from anon, authenticated;
