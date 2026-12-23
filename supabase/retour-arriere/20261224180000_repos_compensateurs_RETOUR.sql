-- Retour arrière du compteur de repos compensateur : retire la table et ses mouvements.
-- À ne lancer qu'après avoir exporté les mouvements si des soldes y ont été saisis.
drop table if exists public.repos_compensateurs;
