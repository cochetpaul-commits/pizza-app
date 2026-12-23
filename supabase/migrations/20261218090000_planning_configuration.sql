-- Configuration du planning (18/12/2026) : les étiquettes de shift (Chaud, Froid, Pizza, Plonge, Bar…)
-- sont séparées des métiers (Chef, Cuisinier…), et chaque équipe a sa couleur.
alter table public.postes add column if not exists type text not null default 'metier' check (type in ('metier','etiquette'));
alter table public.equipes add column if not exists couleur text;
