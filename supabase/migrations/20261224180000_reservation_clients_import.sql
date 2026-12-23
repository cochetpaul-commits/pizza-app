-- Fichier clients du cahier de réservations : reprise du fichier de Zenchef (24/12/2026, Paul).
-- Une fiche par numéro de téléphone. Sont repris : nom, prénom, civilité, e-mail, langue, étiquettes, notes,
-- nombre de réservations, « déjà pas venu », « bloqué », accords pour les e-mails et les SMS d'information.
-- Ne sont PAS repris : date de naissance, allergies, e-mail et téléphone professionnels, société.
-- Idempotente. Ajout pur : aucune fiche existante n'est modifiée ni supprimée, et les droits de la table ne
-- changent pas (aucune lecture depuis le navigateur, tout passe par /api/reservations avec la clé service).

alter table public.reservation_clients
  add column if not exists prenom text,
  add column if not exists civilite text,
  -- Réservations comptées par l'ancien outil ; les venues du cahier s'y ajoutent à l'affichage
  add column if not exists visites_importees integer not null default 0,
  -- « Déjà pas venu » dans l'ancien outil
  add column if not exists absence_importee boolean not null default false,
  add column if not exists bloque boolean not null default false,
  add column if not exists etiquettes text[] not null default '{}',
  add column if not exists langue text,
  add column if not exists optin_email boolean not null default false,
  add column if not exists optin_email_le timestamptz,
  add column if not exists optin_sms boolean not null default false,
  add column if not exists optin_sms_le timestamptz,
  -- 'zenchef' : fiche créée par l'import (un nouvel import peut la réécrire). Vide : fiche créée par le cahier
  -- (l'import ne touche ni son nom ni sa note).
  add column if not exists source text,
  add column if not exists importe_le timestamptz,
  -- Création de la fiche dans l'ancien outil
  add column if not exists cree_origine_le timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'reservation_clients_civilite_check' and conrelid = 'public.reservation_clients'::regclass
  ) then
    alter table public.reservation_clients
      add constraint reservation_clients_civilite_check check (civilite is null or civilite in ('mme', 'm'));
  end if;
end $$;

comment on column public.reservation_clients.visites_importees is 'Réservations comptées par l''ancien outil (Zenchef). Posées par l''import, jamais additionnées.';
comment on column public.reservation_clients.source is '''zenchef'' : fiche créée par l''import du fichier clients. Vide : fiche créée par le cahier.';
comment on column public.reservation_clients.optin_email is 'Accord du client pour les e-mails d''information, repris de l''ancien outil avec sa date (optin_email_le).';
