-- Cahier de réservations : la prise de réservation enrichie (27/12/2026, demande de Paul).
-- Quatre colonnes sur la réservation : ses étiquettes (type d'événement…), sa couleur, la date limite d'une option, et la
-- zone demandée par le client (24/12/2026).
-- APPLIQUÉE EN PRODUCTION le 25/12/2026, après la sauvegarde et avec l'accord de Paul pour cette action précise.
-- Relecture par la discussion Sécurité à faire après coup (étape que Paul a accepté de passer).
-- Retour arrière (efface aussi ce qui aura été saisi dans ces colonnes) :
-- supabase/retour-arriere/20261227100000_reservations_etiquettes_couleur_option_RETOUR.sql.
-- Idempotente. Ajout pur : aucune réservation existante n'est modifiée ni supprimée, et les droits de la table ne
-- changent pas (aucune lecture depuis le navigateur, tout passe par /api/reservations avec la clé de service).
-- Sur une base qui ne l'a pas, le cahier marche comme avant : les réservations se lisent sans ces colonnes, et leur
-- écriture répond « mise à jour de la base non appliquée » sans rien écrire.

alter table public.reservations
  -- Noms d'étiquettes, en texte, comme sur les fiches clients ; 10 au plus
  add column if not exists etiquettes text[] not null default '{}',
  -- Une teinte de la palette fermée de l'appli (TEINTES, src/lib/reservationsEtiquettes.ts) ; vide : aucune
  add column if not exists couleur text,
  -- Une réservation « sous option » a une date limite ; vide : pas d'option. Rien ne s'annule seul quand elle passe.
  add column if not exists option_jusqu_au timestamptz,
  -- La zone que le client a demandée, à part de celle où il est placé ; vide : sans préférence
  add column if not exists zone_souhaitee text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'reservations_etiquettes_check' and conrelid = 'public.reservations'::regclass
  ) then
    alter table public.reservations
      add constraint reservations_etiquettes_check check (coalesce(array_length(etiquettes, 1), 0) <= 10);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'reservations_couleur_check' and conrelid = 'public.reservations'::regclass
  ) then
    alter table public.reservations
      add constraint reservations_couleur_check check (couleur in ('rouge', 'ocre', 'vert', 'sarcelle', 'bleu', 'violet', 'prune', 'gris'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'reservations_zone_souhaitee_check' and conrelid = 'public.reservations'::regclass
  ) then
    alter table public.reservations
      add constraint reservations_zone_souhaitee_check check (zone_souhaitee in ('salle', 'pergolas', 'jardin'));
  end if;
end $$;

comment on column public.reservations.etiquettes is 'Étiquettes de la réservation (type d''événement…) : noms du catalogue « pour les réservations » (etablissement_params, clé reservations_etiquettes), 10 au plus. Jamais une information sur le client : elle va sur sa fiche.';
comment on column public.reservations.couleur is 'Couleur choisie par l''équipe pour repérer la réservation, prise dans la palette de l''appli. Vide : aucune. Ne remplace pas la couleur de l''état.';
comment on column public.reservations.option_jusqu_au is 'Réservation sous option : date et heure limites pour la confirmer. Vide : pas d''option. Elle prend sa place comme une réservation confirmée, le client n''est pas confirmé par e-mail, et rien ne s''annule seul.';

comment on column public.reservations.zone_souhaitee is 'Zone demandée par le client (salle, pergolas, jardin). Vide : sans préférence, l''équipe peut le déplacer. La zone où il est placé reste dans zone.';
