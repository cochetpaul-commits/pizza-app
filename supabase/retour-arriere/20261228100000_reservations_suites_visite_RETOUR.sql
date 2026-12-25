-- Retour arrière de 20261228100000_reservations_suites_visite.sql
-- Efface la trace des messages après no-show et des demandes d'avis (l'ancienne règle ne les accepte pas), rien d'autre.
-- L'historique des demandes d'avis est perdu : si la migration est réappliquée, les compteurs repartent de zéro. Le script
-- éteint donc d'abord les deux envois dans les réglages ; ils ne reprennent que si un responsable les rallume. Sauvegarde avant.
begin;
update public.etablissement_params
  set valeur = jsonb_set(valeur::jsonb, '{suites}', (valeur::jsonb -> 'suites') || '{"absence": false, "avis": false}'::jsonb), updated_at = now()
  where cle = 'reservations' and jsonb_typeof(valeur::jsonb -> 'suites') = 'object';
delete from public.reservation_journal where type in ('absence', 'avis');
alter table public.reservation_journal drop constraint if exists reservation_journal_type_check;
alter table public.reservation_journal add constraint reservation_journal_type_check check (type in (
  'demande', 'confirmation', 'rappel', 'annulation', 'annulation_client', 'reconfirmation_client',
  'message', 'proposition', 'proposition_acceptee', 'proposition_refusee'
));
drop index if exists public.reservation_journal_envoi_unique_idx;
create unique index reservation_journal_envoi_unique_idx on public.reservation_journal (reservation_id, type)
  where type in ('demande', 'confirmation', 'rappel');
commit;
