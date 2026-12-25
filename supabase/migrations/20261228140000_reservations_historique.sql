-- L'historique d'une réservation : qui a changé quoi, et quand (demande de Paul, 25/12/2026).
-- PRÉPARÉE, PAS APPLIQUÉE : sauvegarde, relecture Sécurité et accord de Paul d'abord.
--
-- 1. reservation_historique : une ligne à la création, puis une par changement. C'est la base qui l'écrit (déclencheur),
--    donc aucun chemin n'y échappe : cahier, plan de salle, lien du client, tâche du matin.
--    Les anciennes et nouvelles valeurs ne sont gardées que pour l'état, le jour, l'heure, les couverts, la zone, la table,
--    la couleur et l'option. Pour le nom, le téléphone, l'adresse, la note et les étiquettes, seul le fait qu'ils ont
--    changé est noté, jamais leur contenu.
--    Effacé avec la réservation. `par` : la personne connectée ; vide pour le client (son lien) et la tâche du matin.
-- 2. reservation_journal : le texte des messages écrits par l'équipe (`contenu`) et qui les a envoyés (`par`).
-- Aucune ligne existante n'est modifiée ; les réservations déjà prises commencent leur historique au prochain changement.
begin;

create table if not exists public.reservation_historique (
  id bigint generated always as identity primary key,
  reservation_id uuid not null references public.reservations(id) on delete cascade,
  etablissement_id uuid not null,
  fait_le timestamptz not null default now(),
  -- Sans lien vers les comptes : un compte supprimé laisse son identifiant, et le geste reste celui de l'équipe, pas du client
  par uuid,
  genre text not null check (genre in ('creation', 'modification')),
  champs text[] not null default '{}',
  avant jsonb not null default '{}'::jsonb,
  apres jsonb not null default '{}'::jsonb
);
create index if not exists reservation_historique_reservation_idx on public.reservation_historique (reservation_id, id);

-- Serveur seulement : ni visiteur ni compte connecté ne lit ou n'écrit cette table
alter table public.reservation_historique enable row level security;
revoke all on public.reservation_historique from public, anon, authenticated;
grant select, insert on public.reservation_historique to service_role;
comment on table public.reservation_historique is 'Changements d''une réservation. Écrite par le déclencheur reservations_historique, lue par /api/reservations/historique. Serveur seulement.';

create or replace function public.noter_historique_reservation() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  a jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  n jsonb := to_jsonb(new);
  c text;
  touches text[] := '{}';
  v_avant jsonb := '{}'::jsonb;
  v_apres jsonb := '{}'::jsonb;
begin
  -- Gardés avec leur valeur
  foreach c in array array['statut', 'jour', 'heure', 'couverts', 'zone', 'table_label', 'zone_souhaitee', 'couleur', 'option_jusqu_au', 'origine'] loop
    if tg_op = 'INSERT' then
      if c in ('statut', 'jour', 'heure', 'couverts', 'zone', 'table_label', 'origine') then v_apres := v_apres || jsonb_build_object(c, n -> c); end if;
    elsif (a -> c) is distinct from (n -> c) then
      touches := touches || c;
      v_avant := v_avant || jsonb_build_object(c, a -> c);
      v_apres := v_apres || jsonb_build_object(c, n -> c);
    end if;
  end loop;
  -- Notés sans leur contenu
  if tg_op = 'UPDATE' then
    foreach c in array array['nom', 'prenom', 'civilite', 'telephone', 'email', 'notes', 'etiquettes', 'pris_par', 'jardin_souhaite'] loop
      if (a -> c) is distinct from (n -> c) then touches := touches || c; end if;
    end loop;
    if cardinality(touches) = 0 then return null; end if;
  end if;
  insert into public.reservation_historique (reservation_id, etablissement_id, par, genre, champs, avant, apres)
  values (new.id, new.etablissement_id, new.updated_by, case when tg_op = 'INSERT' then 'creation' else 'modification' end, touches, v_avant, v_apres);
  return null;
exception when others then
  -- L'historique est accessoire : il n'empêche jamais d'enregistrer une réservation
  raise warning 'reservation_historique : %', sqlstate;
  return null;
end;
$$;
revoke all on function public.noter_historique_reservation() from public, anon, authenticated;

drop trigger if exists reservations_historique on public.reservations;
create trigger reservations_historique after insert or update on public.reservations
  for each row execute function public.noter_historique_reservation();

alter table public.reservation_journal add column if not exists contenu text;
alter table public.reservation_journal add column if not exists par uuid references auth.users(id) on delete set null;
alter table public.reservation_journal drop constraint if exists reservation_journal_contenu_check;
alter table public.reservation_journal add constraint reservation_journal_contenu_check check (contenu is null or char_length(contenu) <= 1000);
comment on column public.reservation_journal.contenu is 'Le texte d''un message écrit par l''équipe. Jamais le lien de suivi du client.';

commit;
