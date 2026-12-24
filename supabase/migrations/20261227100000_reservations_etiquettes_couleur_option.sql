-- Cahier de réservations : la prise de réservation enrichie (27/12/2026, demande de Paul).
-- Trois colonnes sur la réservation : ses étiquettes (type d'événement…), sa couleur, et la date limite d'une option.
-- ÉCRITE, NON APPLIQUÉE. Avant de l'appliquer : relecture par la discussion Sécurité, sauvegarde de la base, puis
-- l'accord de Paul pour cette action précise.
-- Retour arrière (efface aussi ce qui aura été saisi dans ces colonnes) :
-- supabase/retour-arriere/20261227100000_reservations_etiquettes_couleur_option_RETOUR.sql.
-- Idempotente. Ajout pur : aucune réservation existante n'est modifiée ni supprimée, et les droits de la table ne
-- changent pas (aucune lecture depuis le navigateur, tout passe par /api/reservations avec la clé de service).
-- Tant qu'elle n'est pas appliquée, le cahier marche comme avant : les réservations se lisent sans ces colonnes, et leur
-- écriture répond « mise à jour de la base non appliquée » sans rien écrire.

alter table public.reservations
  -- Noms d'étiquettes, en texte, comme sur les fiches clients ; 10 au plus
  add column if not exists etiquettes text[] not null default '{}',
  -- Une teinte de la palette fermée de l'appli (TEINTES, src/lib/reservationsEtiquettes.ts) ; vide : aucune
  add column if not exists couleur text,
  -- Une réservation « sous option » a une date limite ; vide : pas d'option. Rien ne s'annule seul quand elle passe.
  add column if not exists option_jusqu_au timestamptz;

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
end $$;

comment on column public.reservations.etiquettes is 'Étiquettes de la réservation (type d''événement…) : noms du catalogue « pour les réservations » (etablissement_params, clé reservations_etiquettes), 10 au plus. Jamais une information sur le client : elle va sur sa fiche.';
comment on column public.reservations.couleur is 'Couleur choisie par l''équipe pour repérer la réservation, prise dans la palette de l''appli. Vide : aucune. Ne remplace pas la couleur de l''état.';
comment on column public.reservations.option_jusqu_au is 'Réservation sous option : date et heure limites pour la confirmer. Vide : pas d''option. Elle prend sa place comme une réservation confirmée, le client n''est pas confirmé par e-mail, et rien ne s''annule seul.';
