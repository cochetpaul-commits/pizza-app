-- Cahier de réservations (23/12/2026, Paul), Bello Mio d'abord : remplacer Zenchef (2 850 € par an).
-- Étape 1 : le cahier interne (réservations prises au téléphone ou sur place) et le fichier des clients,
-- reconnus par leur numéro. Le module public du site et l'affichage de l'appelant viendront s'y brancher.
-- Données personnelles : aucune lecture directe depuis le navigateur, tout passe par /api/reservations (clé service).

create table if not exists public.reservation_clients (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id),
  nom text not null,
  -- Numéro normalisé (+33612345678) : la clé qui reconnaît un habitué
  telephone text,
  email text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (etablissement_id, telephone)
);
alter table public.reservation_clients enable row level security;

create table if not exists public.reservations (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id),
  client_id uuid references public.reservation_clients(id) on delete set null,
  jour date not null,
  heure time not null,
  service text not null check (service in ('midi', 'soir')),
  couverts integer not null check (couverts between 1 and 200),
  nom text not null,
  telephone text,
  email text,
  zone text check (zone in ('salle', 'pergolas', 'jardin')),
  table_label text,
  statut text not null default 'confirmee' check (statut in ('confirmee', 'arrivee', 'annulee', 'no_show')),
  origine text not null default 'telephone' check (origine in ('telephone', 'sur_place', 'en_ligne', 'autre')),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_reservations_jour on public.reservations (etablissement_id, jour);
create index if not exists idx_reservations_client on public.reservations (client_id);
alter table public.reservations enable row level security;

comment on table public.reservations is 'Cahier de réservations. Lecture et écriture par /api/reservations uniquement (clé service).';
comment on table public.reservation_clients is 'Clients du cahier de réservations, reconnus par leur numéro. Lecture et écriture par /api/reservations uniquement.';
