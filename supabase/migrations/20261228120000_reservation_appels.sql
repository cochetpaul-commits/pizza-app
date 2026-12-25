-- Appels du restaurant (25/12/2026, demande de Paul) : Ubefone prévient l'application à chaque étape d'un appel, le cahier
-- montre qui appelle. Idempotente. Deux tables neuves et une fonction : rien d'existant n'est modifié.
-- Deux tables à part, et non `etablissement_params` : celle-ci se lit depuis le navigateur par toute l'équipe de
-- l'établissement. Ici, règles d'accès actives sans aucune règle : seul le serveur lit et écrit.
-- Écrite le 25/12/2026, APPLIQUÉE dans la vraie base le 25/12/2026 sur demande de Paul (sans sauvegarde préalable, à sa demande).
-- Indépendante de 20261228100000 et de 20261228140000. Retour : supabase/retour-arriere/20261228120000_reservation_appels_RETOUR.sql.
begin;

-- L'adresse que l'on colle dans Ubefone porte un code secret ; la base n'en garde que l'empreinte.
create table if not exists public.reservation_telephonie (
  etablissement_id uuid primary key references public.etablissements(id) on delete cascade,
  empreinte text not null unique,
  canal text not null,
  cree_le timestamptz not null default now(),
  cree_par uuid references auth.users(id) on delete set null
);
comment on table public.reservation_telephonie is 'Le branchement de la téléphonie sur le cahier : empreinte du code secret de l''adresse, et canal qui réveille les écrans (il ne porte ni numéro ni nom).';

-- Une ligne par appel reçu, gardée quatorze jours.
create table if not exists public.reservation_appels (
  id uuid primary key default gen_random_uuid(),
  etablissement_id uuid not null references public.etablissements(id) on delete cascade,
  appel_id text not null,
  telephone text,
  etat text not null check (etat in ('sonne', 'decroche', 'attente', 'fini')),
  sonne_le timestamptz not null,
  decroche_le timestamptz,
  fini_le timestamptz,
  recu_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  rappele_le timestamptz,
  rappele_par uuid references auth.users(id) on delete set null,
  unique (etablissement_id, appel_id)
);
comment on table public.reservation_appels is 'Appels reçus par le restaurant, effacés au bout de quatorze jours. telephone vide : numéro masqué.';
create index if not exists reservation_appels_recents_idx on public.reservation_appels (etablissement_id, sonne_le desc);

alter table public.reservation_telephonie enable row level security;
alter table public.reservation_appels enable row level security;
revoke all on public.reservation_telephonie, public.reservation_appels from public, anon, authenticated;
grant select, insert, update, delete on public.reservation_telephonie, public.reservation_appels to service_role;

-- Note une étape d'un appel. Les étapes peuvent arriver en double, en désordre, ou une fois par poste qui sonne :
--   « sonne » ne fait pas revenir en arrière, sauf un appel fini sans décroché : un autre poste prend la suite ;
--   dans les dix secondes qui suivent le décroché, « fini » sans heure de décroché est un autre poste qui cesse de sonner : la
--   conversation continue, et fini_le garde le doute (l'écran la tient alors pour finie bien plus tôt, sans autre nouvelle) ;
--   plus tard, c'est la fin de la conversation, même si le message ne redit pas l'heure du décroché ;
--   un appel décroché puis fini reste fini.
-- Au-delà de soixante appels nouveaux par minute, ce n'est plus un restaurant qui sonne : ils sont laissés de côté.
-- Rend vrai si quelque chose a changé pour les écrans.
create or replace function public.noter_appel_reservation(p_etab uuid, p_appel text, p_telephone text, p_etat text, p_sonne timestamptz, p_decroche timestamptz)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  a public.reservation_appels;
  v_etat text;
  v_doute boolean;
begin
  delete from public.reservation_appels where etablissement_id = p_etab and sonne_le < now() - interval '14 days';
  if not exists (select 1 from public.reservation_appels where etablissement_id = p_etab and appel_id = p_appel)
     and (select count(*) from public.reservation_appels where etablissement_id = p_etab and recu_le > now() - interval '1 minute') >= 60 then
    return false;
  end if;
  insert into public.reservation_appels (etablissement_id, appel_id, telephone, etat, sonne_le, decroche_le, fini_le)
  values (p_etab, p_appel, p_telephone, p_etat, p_sonne, p_decroche, case when p_etat = 'fini' then now() end)
  on conflict (etablissement_id, appel_id) do nothing;
  if found then return true; end if;

  select * into a from public.reservation_appels where etablissement_id = p_etab and appel_id = p_appel for update;
  if not found then return false; end if;
  v_doute := p_etat = 'fini' and p_decroche is null and a.decroche_le is not null and a.etat <> 'fini' and now() < a.decroche_le + interval '10 seconds';
  if v_doute then
    update public.reservation_appels set fini_le = now(), telephone = coalesce(a.telephone, p_telephone) where id = a.id;
    return false;
  end if;
  v_etat := case
    when p_etat = 'sonne' and a.etat = 'fini' and a.decroche_le is null and a.fini_le < now() - interval '2 seconds' then 'sonne'
    when p_etat = 'sonne' then a.etat
    when a.etat = 'fini' and a.decroche_le is not null then a.etat
    else p_etat end;
  if v_etat = a.etat and (p_telephone is null or a.telephone is not null) and (p_decroche is null or a.decroche_le is not null) then
    -- Rien de neuf à montrer, mais l'appel vit encore : une longue attente au menu vocal ne passe pas pour un appel manqué
    if a.etat <> 'fini' then update public.reservation_appels set maj_le = now() where id = a.id; end if;
    return false;
  end if;
  update public.reservation_appels set
    etat = v_etat,
    telephone = coalesce(a.telephone, p_telephone),
    decroche_le = coalesce(a.decroche_le, p_decroche),
    fini_le = case when v_etat = 'fini' then case when a.etat = 'fini' then a.fini_le else now() end end,
    maj_le = now()
  where id = a.id;
  return true;
end;
$$;
revoke all on function public.noter_appel_reservation(uuid, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.noter_appel_reservation(uuid, text, text, text, timestamptz, timestamptz) to service_role;
commit;
