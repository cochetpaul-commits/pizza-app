-- Retour arrière de 20261227100000_reservations_etiquettes_couleur_option.sql : retire les quatre colonnes de la
-- réservation (étiquettes, couleur, date limite d'option, zone demandée) et leurs trois contraintes. Tout ce qui y a été saisi est
-- perdu : faire une sauvegarde avant. Les réservations elles-mêmes ne sont pas touchées ; le cahier remarche alors
-- « comme avant » (les réservations se lisent sans ces colonnes).
alter table public.reservations
  drop constraint if exists reservations_etiquettes_check,
  drop constraint if exists reservations_couleur_check,
  drop constraint if exists reservations_zone_souhaitee_check;
alter table public.reservations
  drop column if exists etiquettes,
  drop column if exists couleur,
  drop column if exists option_jusqu_au,
  drop column if exists zone_souhaitee;
