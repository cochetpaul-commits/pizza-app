-- Étiquettes rattachées aux personnes (20/12/2026) : les collaborateurs habituels d'une étiquette,
-- pour la proposer en premier à la création d'un service.
alter table public.postes add column if not exists employes_ids uuid[] not null default '{}';
