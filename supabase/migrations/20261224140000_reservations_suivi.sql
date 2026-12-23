-- Suivi d'une réservation par le client (24/12/2026) : un lien secret dans l'e-mail de confirmation pour annuler ou
-- reconfirmer sans téléphoner, et le journal de ce qui a été envoyé ou fait.
-- Rien n'est ouvert au public par cette migration : le lien ne montre qu'une réservation, à qui en tient le jeton.
-- Idempotente. Ajout pur : aucune donnée existante n'est modifiée ni supprimée (les réservations déjà prises gardent
-- un jeton vide ; elles en reçoivent un au moment où un e-mail doit partir).

-- Le jeton du lien de suivi : tiré au hasard par le serveur, jamais rendu au cahier
alter table public.reservations add column if not exists jeton uuid;
create unique index if not exists reservations_jeton_idx on public.reservations (jeton) where jeton is not null;
comment on column public.reservations.jeton is 'Jeton secret du lien /reserver/suivi. Lu par le serveur seulement, jamais rendu au cahier.';

-- Le journal : une ligne par e-mail parti (ou réservé pour partir) et par geste du client depuis son lien.
--   demande               : accusé de réception d'une demande en attente
--   confirmation          : e-mail « votre réservation est confirmée »
--   rappel                : rappel de la veille, avec demande de reconfirmation
--   annulation            : e-mail qui confirme au client son annulation
--   annulation_client     : le client a annulé depuis son lien
--   reconfirmation_client : le client a confirmé sa venue depuis son lien
create table if not exists public.reservation_journal (
  id bigint generated always as identity primary key,
  reservation_id uuid not null references public.reservations(id) on delete cascade,
  etablissement_id uuid not null,
  type text not null check (type in ('demande', 'confirmation', 'rappel', 'annulation', 'annulation_client', 'reconfirmation_client')),
  issue text not null check (issue in ('en_cours', 'envoye', 'non_envoye', 'fait')),
  cree_le timestamptz not null default now()
);
create index if not exists reservation_journal_reservation_idx on public.reservation_journal (reservation_id);
-- C'est cet index qui empêche un double envoi : l'envoi se réserve par une ligne « en_cours », et une seule passe
create unique index if not exists reservation_journal_envoi_unique_idx on public.reservation_journal (reservation_id, type)
  where type in ('demande', 'confirmation', 'rappel');

-- Aucune règle d'accès : ni visiteur ni compte connecté ne lit ou n'écrit cette table
alter table public.reservation_journal enable row level security;
revoke all on public.reservation_journal from public, anon, authenticated;
grant select, insert, update, delete on public.reservation_journal to service_role;
comment on table public.reservation_journal is 'Journal des e-mails et des gestes du client sur une réservation. Serveur seulement (/api/reservations, /api/public/reservations/suivi, cron du rappel).';
