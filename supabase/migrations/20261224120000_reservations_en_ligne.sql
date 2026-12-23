-- Réservation en ligne (24/12/2026) : le verrou qui empêche deux demandes du site, arrivées au même instant,
-- de prendre la même table. Le moteur de disponibilité reste dans l'application ; ici, seulement un bail court
-- par établissement, jour et service : une seule demande à la fois relit le cahier puis écrit.
-- (La route ne prend qu'un bail par journée, sous la valeur « soir » : les tables se comptent sur tout le jour.)
-- Rien n'est ouvert au public par cette migration : la réservation en ligne reste fermée tant que le réglage
-- « ouvert » n'est pas activé dans le cahier.
-- Idempotente. Ajout pur : aucune table existante n'est modifiée.

create table if not exists public.reservation_verrous (
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  jour date not null,
  service text not null check (service in ('midi', 'soir')),
  jeton uuid not null,
  expire_le timestamptz not null,
  primary key (etablissement_id, jour, service)
);
-- Aucune règle d'accès : ni visiteur ni compte connecté ne lit ou n'écrit cette table
alter table public.reservation_verrous enable row level security;
revoke all on public.reservation_verrous from public, anon, authenticated;
grant select, insert, update, delete on public.reservation_verrous to service_role;
comment on table public.reservation_verrous is 'Bail court pris par /api/public/reservations avant d''enregistrer une demande en ligne. Serveur seulement.';

-- Prend le bail s'il est libre ou expiré, d'un seul ordre. Vrai si le bail appartient à p_jeton à la sortie.
create or replace function public.prendre_verrou_reservation(p_etab uuid, p_jour date, p_service text, p_jeton uuid, p_secondes int)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.reservation_verrous as v (etablissement_id, jour, service, jeton, expire_le)
  values (p_etab, p_jour, p_service, p_jeton, now() + make_interval(secs => greatest(1, least(coalesce(p_secondes, 10), 60))))
  on conflict (etablissement_id, jour, service) do update
    set jeton = excluded.jeton, expire_le = excluded.expire_le
    where v.expire_le < now();
  return exists (
    select 1 from public.reservation_verrous
    where etablissement_id = p_etab and jour = p_jour and service = p_service and jeton = p_jeton and expire_le >= now()
  );
end;
$$;

-- Rend le bail, seulement s'il appartient encore à p_jeton. Au passage, les baux expirés depuis longtemps s'effacent.
create or replace function public.rendre_verrou_reservation(p_etab uuid, p_jour date, p_service text, p_jeton uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.reservation_verrous
  where etablissement_id = p_etab and jour = p_jour and service = p_service and jeton = p_jeton;
  delete from public.reservation_verrous where expire_le < now() - interval '1 day';
end;
$$;

revoke all on function public.prendre_verrou_reservation(uuid, date, text, uuid, int) from public, anon, authenticated;
revoke all on function public.rendre_verrou_reservation(uuid, date, text, uuid) from public, anon, authenticated;
grant execute on function public.prendre_verrou_reservation(uuid, date, text, uuid, int) to service_role;
grant execute on function public.rendre_verrou_reservation(uuid, date, text, uuid) to service_role;

-- Les essais des visiteurs (24/12/2026) : chaque demande envoyée depuis le site, acceptée ou refusée, laisse une ligne
-- par empreinte (adresse de connexion, numéro, e-mail ; jamais la valeur en clair). La route compte les essais d'une
-- même empreinte sur dix minutes et cesse de répondre au-delà. Les lignes s'effacent au bout d'un jour.
create table if not exists public.reservation_essais (
  id bigint generated always as identity primary key,
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  cle text not null check (char_length(cle) between 1 and 80),
  cree_le timestamptz not null default now()
);
create index if not exists reservation_essais_cle_idx on public.reservation_essais (etablissement_id, cle, cree_le);
create index if not exists reservation_essais_cree_le_idx on public.reservation_essais (cree_le);
-- Aucune règle d'accès : ni visiteur ni compte connecté ne lit ou n'écrit cette table
alter table public.reservation_essais enable row level security;
revoke all on public.reservation_essais from public, anon, authenticated;
grant select, insert, update, delete on public.reservation_essais to service_role;
comment on table public.reservation_essais is 'Essais de réservation en ligne par empreinte de visiteur, comptés par /api/public/reservations. Serveur seulement.';

-- Note un essai pour chaque empreinte (cinq au plus) et rend, pour chacune, le nombre d'essais sur la fenêtre, celui-ci compris.
create or replace function public.noter_essais_reservation(p_etab uuid, p_cles text[], p_secondes int)
returns table (cle text, essais integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  v_cles text[] := coalesce(p_cles[1:5], '{}');
begin
  delete from public.reservation_essais e where e.cree_le < now() - interval '1 day';
  insert into public.reservation_essais (etablissement_id, cle)
  select p_etab, c.valeur from unnest(v_cles) as c(valeur) where c.valeur is not null and c.valeur <> '';
  return query
    select e.cle, count(*)::integer
    from public.reservation_essais e
    where e.etablissement_id = p_etab and e.cle = any(v_cles)
      and e.cree_le >= now() - make_interval(secs => greatest(1, least(coalesce(p_secondes, 600), 86400)))
    group by e.cle;
end;
$$;

revoke all on function public.noter_essais_reservation(uuid, text[], int) from public, anon, authenticated;
grant execute on function public.noter_essais_reservation(uuid, text[], int) to service_role;
