-- Every account must hold its primary role in user_roles.
--
-- 20261113000000 backfilled user_roles once, but nothing wrote a row for
-- accounts created afterwards. Permission helpers such as can_manage_fees()
-- read user_roles, so a bursar or secretary added later was refused when
-- recording a payment.

create or replace function public.sync_primary_user_role()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  -- A changed primary role takes its old primary row with it. Extra hats
  -- (is_primary = false) are left alone.
  if tg_op = 'UPDATE' and old.role is distinct from new.role then
    delete from public.user_roles
    where user_id = new.id and is_primary and role::text = old.role::text;
  end if;

  if new.role::text = any (enum_range(null::public.app_role)::text[]) then
    update public.user_roles set is_primary = false
    where user_id = new.id and is_primary and role::text <> new.role::text;

    insert into public.user_roles (user_id, role, is_primary)
    values (new.id, new.role::text::public.app_role, true)
    on conflict (user_id, role) do update set is_primary = true;
  end if;

  return new;
end;
$$;

revoke all on function public.sync_primary_user_role() from public;

drop trigger if exists users_sync_primary_role on public.users;
create trigger users_sync_primary_role
after insert or update of role on public.users
for each row execute function public.sync_primary_user_role();

-- Repair accounts created since the original backfill. Only people with no
-- role rows at all, so a deliberately edited set of hats is not touched.
insert into public.user_roles (user_id, role, is_primary)
select u.id, u.role::text::public.app_role, true
from public.users u
where u.role::text = any (enum_range(null::public.app_role)::text[])
  and not exists (select 1 from public.user_roles r where r.user_id = u.id)
on conflict (user_id, role) do nothing;
