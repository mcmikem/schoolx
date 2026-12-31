-- Every signed-in login, in any school, could list all active promo codes and
-- use one at checkout. Codes are checked on the server with the service role,
-- which ignores these rules, so no login needs to read the table.
alter table public.promo_codes enable row level security;
drop policy if exists "Active promo codes readable" on public.promo_codes;
