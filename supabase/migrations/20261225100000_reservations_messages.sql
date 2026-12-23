-- Cahier de réservations (25/12/2026) : « Envoyer un message » et « Proposer un nouvel horaire ».
-- Idempotente. Ajout pur : aucune réservation ni aucune ligne du journal n'est modifiée ou supprimée.
-- Rien n'est ouvert au public par cette migration : la proposition ne se lit que par le cahier (employé connecté)
-- et par la page de suivi, à qui tient le jeton secret de la réservation.
-- Tant qu'elle n'est pas appliquée, le cahier marche comme avant ; le message et la proposition répondent
-- « mise à jour de la base pas encore appliquée » et n'envoient rien.

-- Le nouvel horaire proposé au client, tant qu'il n'a pas répondu. Une seule proposition par réservation.
-- Les trois colonnes sont vides ensemble (rien de proposé) ou remplies ensemble.
alter table public.reservations
  add column if not exists proposition_jour date,
  add column if not exists proposition_heure time,
  add column if not exists proposition_le timestamptz;
comment on column public.reservations.proposition_jour is 'Jour du nouvel horaire proposé au client par e-mail ; vide quand rien n''est proposé, ou une fois la réponse donnée.';
comment on column public.reservations.proposition_heure is 'Heure du nouvel horaire proposé au client.';
comment on column public.reservations.proposition_le is 'Instant de la proposition (sert aussi à refuser une écriture partie d''une proposition remplacée).';

-- Le journal accepte quatre types de plus :
--   message              : message libre de l'équipe, envoyé par e-mail (plusieurs par réservation)
--   proposition          : e-mail « nous vous proposons … à la place de … »
--   proposition_acceptee : le client a accepté le nouvel horaire depuis son lien
--   proposition_refusee  : le client garde son horaire
-- La contrainte de type est remplacée par une plus large : toutes les lignes existantes la respectent déjà, aucune
-- n'est touchée. L'index unique reservation_journal_envoi_unique_idx (demande, confirmation, rappel) ne change pas :
-- les nouveaux types n'y entrent pas, plusieurs messages par réservation sont donc possibles.
-- La contrainte d'origine s'appelle reservation_journal_type_check (nom donné par la base) ; si elle porte un autre
-- nom, elle est retrouvée par son contenu, pour qu'il n'en reste pas une ancienne qui refuserait les nouveaux types.
do $$
declare
  ancienne record;
begin
  if to_regclass('public.reservation_journal') is not null then
    for ancienne in
      select conname from pg_constraint
      where conrelid = 'public.reservation_journal'::regclass and contype = 'c'
        and pg_get_constraintdef(oid) like '%reconfirmation_client%'
    loop
      execute format('alter table public.reservation_journal drop constraint %I', ancienne.conname);
    end loop;
    alter table public.reservation_journal add constraint reservation_journal_type_check check (type in (
      'demande', 'confirmation', 'rappel', 'annulation', 'annulation_client', 'reconfirmation_client',
      'message', 'proposition', 'proposition_acceptee', 'proposition_refusee'
    ));
  end if;
end $$;
