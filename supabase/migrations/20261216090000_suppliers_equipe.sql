-- Équipe d'un fournisseur (16/12/2026, Paul) : les équipiers ne voient que les commandes de leur équipe.
alter table public.suppliers add column if not exists equipe text not null default 'cuisine' check (equipe in ('salle','cuisine','les_deux'));
comment on column public.suppliers.equipe is 'Equipe qui commande et reçoit ce fournisseur : salle, cuisine ou les_deux. Les équipiers ne voient que les commandes de leur équipe.';
update public.suppliers set equipe='salle' where name in ('Carniato','Vinoflo','Cozigou','Cafés Celtik');
update public.suppliers set equipe='les_deux' where name in ('Hyg-up','Metro');
