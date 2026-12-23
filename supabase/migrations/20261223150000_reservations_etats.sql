-- Cahier de réservations (23/12/2026) : les états d'une réservation passent de quatre à onze, dans l'ordre de la
-- vie d'une table. Liste arrêtée avec la direction, d'après ceux de l'ancien outil de réservation.
-- Les quatre états existants gardent leur nom : aucune ligne n'est à reprendre.
alter table public.reservations drop constraint if exists reservations_statut_check;
alter table public.reservations add constraint reservations_statut_check check (statut in (
  'en_attente', 'confirmee', 'a_reconfirmer', 'reconfirmee', 'arrivee', 'assise', 'addition', 'terminee',
  'annulee', 'no_show', 'liste_attente'
));

-- Fiche de réservation : qui l'a prise (membre du personnel), prénom et civilité du client.
-- Colonnes vides pour les réservations existantes.
alter table public.reservations add column if not exists pris_par text;
alter table public.reservations add column if not exists prenom text;
alter table public.reservations add column if not exists civilite text;
alter table public.reservations drop constraint if exists reservations_civilite_check;
alter table public.reservations add constraint reservations_civilite_check check (civilite is null or civilite in ('mme', 'm'));
