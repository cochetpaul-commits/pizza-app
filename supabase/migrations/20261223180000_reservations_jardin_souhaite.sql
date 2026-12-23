-- Question posée au client à la prise de réservation : « Installation au jardin si la météo le permet ? »
alter table public.reservations add column if not exists jardin_souhaite boolean not null default false;
