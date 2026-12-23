-- Cahier de réservations (23/12/2026) : les états d'une réservation passent de quatre à onze, dans l'ordre de la
-- vie d'une table. Liste arrêtée avec la direction, d'après ceux de l'ancien outil de réservation.
-- Les quatre états existants gardent leur nom : aucune ligne n'est à reprendre.
alter table public.reservations drop constraint if exists reservations_statut_check;
alter table public.reservations add constraint reservations_statut_check check (statut in (
  'en_attente', 'confirmee', 'a_reconfirmer', 'reconfirmee', 'arrivee', 'assise', 'addition', 'terminee',
  'annulee', 'no_show', 'liste_attente'
));
