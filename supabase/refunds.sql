-- Refunds: a customer can ask within 7 days while the plan is not used; the site owner records the money sent back.
-- Run after free-demo.sql; running it again does no harm. src/lib/plans.ts has the same number of days (a test compares them).

alter table orders drop constraint if exists orders_status_check;
alter table orders add constraint orders_status_check check (status in ('pending','approved','rejected','refund_asked','refunded'));
alter table orders add column if not exists terms text check (length(terms) <= 20);              -- the terms the customer agreed to
alter table orders add column if not exists refunded_at timestamptz;
alter table orders add column if not exists refund_utr text check (refund_utr ~ '^[0-9]{12}$');

drop function if exists place_order(text, text);                                                 -- the website may still send two values: the third has a default
create or replace function place_order(p_service text, p_utr text, p_terms text default null) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from pay_settings) then raise exception 'Payments are not open yet'; end if;
  if price_of(p_service) is null then raise exception 'This service is not on sale yet'; end if;
  if (select count(*) from orders where owner_id = auth.uid() and status = 'pending') >= 3 then raise exception 'Three payments are already waiting to be checked'; end if;
  insert into orders (owner_id, service, amount, utr, terms) values (auth.uid(), p_service, price_of(p_service), regexp_replace(p_utr, '\s', '', 'g'), p_terms);
end $$;

-- From this moment the plan cannot be used: only 'approved' plans open an event.
create or replace function ask_refund(p_order bigint) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update orders set status = 'refund_asked' where id = p_order and owner_id = auth.uid() and auction is null and tournament is null
    and (status = 'pending' or (status = 'approved' and decided_at > now() - interval '7 days'));
  if not found then raise exception 'A refund is possible within 7 days, and only before the plan is used. Contact us if something went wrong'; end if;
end $$;

create or replace function refund_order(p_order bigint, p_utr text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform only_admin();
  if regexp_replace(p_utr, '\s', '', 'g') !~ '^[0-9]{12}$' or p_utr is null then raise exception 'Write the 12-digit UTR of the money you sent back'; end if;
  update orders set status = 'refunded', refunded_at = now(), refund_utr = regexp_replace(p_utr, '\s', '', 'g') where id = p_order and status in ('pending', 'approved', 'refund_asked');
  if not found then raise exception 'This payment cannot be refunded'; end if;
end $$;

create or replace function decide_order(p_order bigint, p_ok boolean, p_note text default null) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform only_admin();
  update orders set status = case when p_ok then 'approved' else 'rejected' end, note = nullif(trim(p_note), ''),
    decided_at = case when status = 'refund_asked' then coalesce(decided_at, now()) else now() end      -- a plan that is kept does not get a new year
    where id = p_order and auction is null and tournament is null and status <> 'refunded';
  if not found then raise exception 'This payment was already used for an event, or the money was returned'; end if;
end $$;

create or replace function admin_orders() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform only_admin();
  return coalesce((select jsonb_agg(x) from (select to_jsonb(o) - 'owner_id' || jsonb_build_object('email', u.email) x
    from orders o left join auth.users u on u.id = o.owner_id order by o.status not in ('pending', 'refund_asked'), o.id desc) y), '[]');
end $$;

revoke execute on function place_order(text, text, text), ask_refund(bigint), refund_order(bigint, text) from public, anon, authenticated;
grant execute on function place_order(text, text, text), ask_refund(bigint), refund_order(bigint, text) to authenticated;
