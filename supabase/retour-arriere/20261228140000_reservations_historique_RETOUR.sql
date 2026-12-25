-- Retour arrière de 20261228140000_reservations_historique.sql
-- Efface l'historique des changements et le texte des messages déjà envoyés. Les réservations, les fiches clients et le
-- journal des envois (types et dates) ne sont pas touchés.
begin;
drop trigger if exists reservations_historique on public.reservations;
drop function if exists public.noter_historique_reservation();
drop table if exists public.reservation_historique;
alter table public.reservation_journal drop constraint if exists reservation_journal_contenu_check;
alter table public.reservation_journal drop column if exists contenu;
alter table public.reservation_journal drop column if exists par;
commit;
