-- Retour arrière de 20261228120000_reservation_appels.sql
-- Efface les appels notés (quatorze jours au plus) et le branchement : l'adresse collée dans Ubefone ne répond plus,
-- la vider chez eux AVANT de lancer ce script, pour ne pas les laisser envoyer dans le vide. Rien d'autre n'est touché.
begin;
drop function if exists public.noter_appel_reservation(uuid, text, text, text, timestamptz, timestamptz);
drop table if exists public.reservation_appels;
drop table if exists public.reservation_telephonie;
commit;
