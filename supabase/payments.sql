-- Plans and payments: UPI, checked by hand by the site owner.
-- Run ONCE, after schema.sql and tournaments.sql. Payment is asked for only after the site owner saves a UPI ID on /organiser/admin/.

create table admins (user_id uuid primary key references auth.users on delete cascade);   -- the site owner; added by hand, see docs/SETUP.md

create table pay_settings (                            -- one row; no row = payments are off and everything is free
  id      boolean primary key default true check (id),
  upi     text not null constraint upi_check check (upi ~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,32}$'),
  payee   text not null check (length(trim(payee)) between 2 and 60),
  contact text check (length(contact) <= 60)
);

create table orders (
  id         bigint generated always as identity primary key,
  owner_id   uuid references auth.users on delete set null,        -- a payment record stays when the account goes
  service    text not null check (service in ('auction','full')),
  amount     int not null,                             -- real rupees, the price on that day
  utr        text not null constraint utr_check check (utr ~ '^[0-9]{12}$'),   -- UPI reference number
  status     text not null default 'pending' check (status in ('pending','approved','rejected')),
  note       text check (length(note) <= 200),
  auction    text,                                     -- code of the auction this payment was used for
  tournament text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index orders_utr on orders (utr) where status <> 'rejected';
create index orders_owner on orders (owner_id);

alter table admins enable row level security; alter table pay_settings enable row level security; alter table orders enable row level security;

-- ───────────── internal ─────────────
create function price_of(p_service text) returns int language sql immutable as $$      -- same numbers as src/lib/plans.ts; a test compares them
  select case p_service when 'auction' then 999 when 'full' then 1999 end $$;

create function must_pay(p_owner uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from pay_settings) and not exists (select 1 from admins where user_id = p_owner) $$;

-- The real auction, or publishing a tournament, uses up one approved payment.
create function use_plan() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not must_pay(new.owner_id) then return new; end if;
  if tg_table_name = 'auctions' then
    update orders set auction = new.code where id = (select id from orders where owner_id = new.owner_id and status = 'approved' and auction is null
      order by service, id limit 1 for update);        -- 'auction' before 'full'
  else
    if exists (select 1 from orders where tournament = new.code) then return new; end if;                -- hidden and published again
    update orders set tournament = new.code where id = (select id from orders where owner_id = new.owner_id and status = 'approved' and service = 'full' and tournament is null
      order by id limit 1 for update);
  end if;
  if not found then raise exception 'This needs a plan. Setting up and practice stay free. Open Plans and payments in your account'; end if;
  return new;
end $$;
create trigger auction_plan before update of status on auctions for each row when (old.status <> 'live' and new.status = 'live') execute function use_plan();
create trigger tournament_plan before update of status on tournaments for each row when (old.status = 'draft' and new.status <> 'draft') execute function use_plan();

create function only_admin() returns void language plpgsql stable security definer set search_path = public, pg_temp as $$
begin if not exists (select 1 from admins where user_id = auth.uid()) then raise exception 'Only the site owner can do this'; end if; end $$;

-- ───────────── for a signed-in organiser ─────────────
create function my_plans() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  return jsonb_build_object(
    'admin', exists (select 1 from admins where user_id = auth.uid()),
    'must_pay', must_pay(auth.uid()),
    'pay', (select to_jsonb(s) - 'id' from pay_settings s),
    'can', (select jsonb_build_object('auction', count(*) filter (where auction is null), 'tournament', count(*) filter (where service = 'full' and tournament is null))
            from orders where owner_id = auth.uid() and status = 'approved'),
    'orders', coalesce((select jsonb_agg(to_jsonb(o) - 'owner_id' order by o.id desc) from orders o where o.owner_id = auth.uid()), '[]'));
end $$;

create function place_order(p_service text, p_utr text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from pay_settings) then raise exception 'Payments are not open yet'; end if;
  if price_of(p_service) is null then raise exception 'This service is not on sale yet'; end if;
  if (select count(*) from orders where owner_id = auth.uid() and status = 'pending') >= 3 then raise exception 'Three payments are already waiting to be checked'; end if;
  insert into orders (owner_id, service, amount, utr) values (auth.uid(), p_service, price_of(p_service), regexp_replace(p_utr, '\s', '', 'g'));
end $$;

-- ───────────── for the site owner ─────────────
create function admin_orders() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform only_admin();
  return coalesce((select jsonb_agg(x) from (select to_jsonb(o) - 'owner_id' || jsonb_build_object('email', u.email) x
    from orders o left join auth.users u on u.id = o.owner_id order by o.status <> 'pending', o.id desc limit 200) y), '[]');
end $$;

create function decide_order(p_order bigint, p_ok boolean, p_note text default null) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform only_admin();
  update orders set status = case when p_ok then 'approved' else 'rejected' end, note = nullif(trim(p_note), ''), decided_at = now()
    where id = p_order and auction is null and tournament is null;
  if not found then raise exception 'This payment was already used for an event'; end if;
end $$;

create function save_payment(p_upi text, p_payee text, p_contact text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform only_admin();
  if nullif(trim(p_upi), '') is null then delete from pay_settings; return; end if;                      -- an empty UPI ID turns payments off
  insert into pay_settings (upi, payee, contact) values (trim(p_upi), trim(p_payee), nullif(trim(p_contact), ''))
    on conflict (id) do update set upi = excluded.upi, payee = excluded.payee, contact = excluded.contact;
end $$;

-- ───────────── who may call what ─────────────
revoke all on admins, pay_settings, orders from public, anon, authenticated;
revoke execute on function price_of(text), must_pay(uuid), use_plan(), only_admin(), my_plans(), place_order(text, text), admin_orders(), decide_order(bigint, boolean, text), save_payment(text, text, text) from public, anon, authenticated;
grant execute on function my_plans(), place_order(text, text), admin_orders(), decide_order(bigint, boolean, text), save_payment(text, text, text) to authenticated;
