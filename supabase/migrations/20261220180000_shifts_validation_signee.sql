-- Signature de la validation (20/12/2026) : qui a validé un service, et quand. La base l'écrit elle-même
-- (personne ne peut la saisir) ; elle s'efface quand le service est dévalidé. Une validation venue de la
-- recopie Combo n'a pas de signataire.
alter table public.shifts add column if not exists valide_par_nom text, add column if not exists valide_le timestamptz;
create or replace function public.shifts_validation_signee() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.statut = 'validé' then
    if (tg_op = 'INSERT' or old.statut is distinct from 'validé') then
      if auth.uid() is not null then
        new.valide_par_nom := (select coalesce(nullif(btrim(display_name), ''), 'Un responsable') from profiles where id = auth.uid());
        new.valide_le := now();
      else
        new.valide_par_nom := null; new.valide_le := null;
      end if;
    else
      new.valide_par_nom := old.valide_par_nom; new.valide_le := old.valide_le;
    end if;
  else
    new.valide_par_nom := null; new.valide_le := null;
  end if;
  return new;
end $$;
drop trigger if exists trg_shifts_validation_signee on public.shifts;
create trigger trg_shifts_validation_signee before insert or update on public.shifts for each row execute function public.shifts_validation_signee();
revoke execute on function public.shifts_validation_signee() from public, anon, authenticated;
