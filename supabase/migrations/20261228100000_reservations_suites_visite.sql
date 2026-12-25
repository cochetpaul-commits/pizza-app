-- Après la visite (25/12/2026, demande de Paul) : message bienveillant après un no-show, demande d'avis Google.
-- Deux types de plus au journal des e-mails (reservation_journal), et l'index qui empêche un double envoi les couvre.
-- Ajout pur : aucune ligne n'est modifiée ni effacée, aucune colonne, aucun accès ne change.
-- Ne pas rejouer ensuite 20261225100000 : elle remettrait la liste sans « absence » ni « avis ».
begin;
alter table public.reservation_journal drop constraint if exists reservation_journal_type_check;
alter table public.reservation_journal add constraint reservation_journal_type_check check (type in (
  'demande', 'confirmation', 'rappel', 'annulation', 'annulation_client', 'reconfirmation_client',
  'message', 'proposition', 'proposition_acceptee', 'proposition_refusee', 'absence', 'avis'
));
drop index if exists public.reservation_journal_envoi_unique_idx;
create unique index reservation_journal_envoi_unique_idx on public.reservation_journal (reservation_id, type)
  where type in ('demande', 'confirmation', 'rappel', 'absence', 'avis');
commit;
