-- Fichier clients du cahier de réservations : préférences du client (26/12/2026, demande de Paul).
-- Deux colonnes sur la fiche : ses tables préférées, dans l'ordre, et ses plats habituels.
-- APPLIQUÉE à la vraie base le 24/12/2026, avec l'accord de Paul pour ces deux colonnes, sauvegarde remise à plus tard
-- par lui. Contrôlé après coup : 23 824 fiches avant et après, aucune modifiée. Reste à relire par la discussion Sécurité.
-- Retour arrière (efface aussi les préférences saisies) :
-- supabase/retour-arriere/20261226100000_reservation_clients_preferences_RETOUR.sql.
-- Idempotente. Ajout pur : aucune fiche existante n'est modifiée ni supprimée, et les droits de la table ne changent
-- pas (aucune lecture depuis le navigateur, tout passe par /api/reservations avec la clé de service).
-- Tant qu'elle n'est pas appliquée, le cahier marche comme avant : la fiche se lit sans ces deux colonnes, et leur
-- écriture répond « mise à jour de la base non appliquée » sans rien écrire.

alter table public.reservation_clients
  -- Noms de tables du plan de salle, dans l'ordre de préférence du client (la première est la préférée) ; 6 au plus
  add column if not exists tables_preferees text[] not null default '{}',
  -- Liste de { "id", "nom", "type", "note"? } : l'identifiant du plat à la carte (touche de caisse) et l'instantané de
  -- son nom et de son type, pour garder la trace quand le plat quitte la carte ; 12 au plus. Jamais de prix.
  add column if not exists plats_habituels jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'reservation_clients_tables_preferees_check' and conrelid = 'public.reservation_clients'::regclass
  ) then
    alter table public.reservation_clients
      add constraint reservation_clients_tables_preferees_check check (coalesce(array_length(tables_preferees, 1), 0) <= 6);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'reservation_clients_plats_habituels_check' and conrelid = 'public.reservation_clients'::regclass
  ) then
    alter table public.reservation_clients
      add constraint reservation_clients_plats_habituels_check check (jsonb_typeof(plats_habituels) = 'array' and jsonb_array_length(plats_habituels) <= 12);
  end if;
end $$;

comment on column public.reservation_clients.tables_preferees is 'Tables préférées du client : noms de tables du plan de salle, dans l''ordre de préférence, 6 au plus. Le cahier propose d''abord la première qui est libre.';
comment on column public.reservation_clients.plats_habituels is 'Plats habituels du client : liste de { id, nom, type, note? }, 12 au plus. Instantané du nom pris dans la carte au moment du choix. Aucun prix.';
