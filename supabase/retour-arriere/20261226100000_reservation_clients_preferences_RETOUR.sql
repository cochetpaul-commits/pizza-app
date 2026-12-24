-- Retour arrière de 20261226100000_reservation_clients_preferences.sql : retire les deux colonnes des préférences du
-- client (tables préférées, plats habituels) et leurs deux contraintes. Tout ce qui y a été saisi est perdu : faire une
-- sauvegarde avant. Le reste de la fiche client n'est pas touché ; le cahier remarche alors « comme avant » (la fiche
-- se lit sans ces colonnes).
alter table public.reservation_clients
  drop constraint if exists reservation_clients_tables_preferees_check,
  drop constraint if exists reservation_clients_plats_habituels_check;
alter table public.reservation_clients
  drop column if exists tables_preferees,
  drop column if exists plats_habituels;
