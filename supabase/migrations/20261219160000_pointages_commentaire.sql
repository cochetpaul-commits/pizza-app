-- Commentaire saisi au pointage d'une arrivée en retard (19/12/2026)
alter table public.pointages add column if not exists commentaire text check (commentaire is null or char_length(commentaire) <= 200);
