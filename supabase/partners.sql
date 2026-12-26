-- Partners (turfs, clubs, associations): a code gives their organisers a discount and the partner a share.
-- Packages: several events paid at once; the owner uses them or gives them away with a link.
-- Contact details: optional, and offers go only to people who said yes.
-- Run after refunds.sql; running it again does no harm. src/lib/plans.ts has the same prices (a test compares them).

create table if not exists partners (
  id         bigint generated always as identity primary key,
  owner_id   uuid unique references auth.users on delete set null,
  name       text not null constraint partner_name check (length(trim(name)) between 2 and 60),
  kind       text not null constraint partner_kind check (kind in ('turf', 'club', 'association', 'other')),
  area       text not null constraint partner_area check (length(trim(area)) between 2 and 60),
  phone      text not null constraint partner_phone check (phone ~ '^[0-9]{10}$'),
  upi        text constraint partner_upi check (upi ~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,32}$'),       -- where the share goes
  code       text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
  status     text not null default 'pending' check (status in ('pending', 'approved', 'blocked')),
  created_at timestamptz not null default now()
);
alter table partners enable row level security;
revoke all on partners from public, anon, authenticated;
alter table partners add column if not exists address text constraint partner_address check (length(address) between 5 and 200);
alter table partners add column if not exists map text constraint partner_map check (length(map) <= 1000 and map ~ '^https://(maps\.app\.goo\.gl|goo\.gl/maps|share\.google|((www|maps)\.)?google\.(com|co\.in)/maps)[/?@][^[:space:]"''<>]+$');

create table if not exists contacts (
  user_id   uuid primary key references auth.users on delete cascade,
  phone     text constraint contact_phone check (phone ~ '^[0-9]{10}$'),
  city      text constraint contact_city check (length(city) between 2 and 60),
  offers_at timestamptz                                                       -- when this person said yes to offers; empty = send nothing
);
alter table contacts enable row level security;
revoke all on contacts from public, anon, authenticated;

alter table orders add column if not exists partner bigint references partners on delete set null;   -- whose code was used
alter table orders add column if not exists share int not null default 0;                            -- what the partner gets, once the plan is used
alter table orders add column if not exists share_utr text check (share_utr ~ '^[0-9]{12}$');
alter table orders add column if not exists share_at timestamptz;
alter table orders add column if not exists pack bigint references orders on delete cascade;         -- one event of this package
alter table orders add column if not exists giver_id uuid references auth.users on delete set null;  -- who gave this event away
alter table orders add column if not exists gift uuid unique;                                        -- in the gift link; empty again after somebody took it
alter table orders alter column utr drop not null;
alter table orders drop constraint if exists orders_utr_paid;
alter table orders add constraint orders_utr_paid check (utr is not null or amount = 0);             -- only a free event or one from a package has no UTR
create index if not exists orders_pack on orders (pack);
create index if not exists orders_partner on orders (partner);
create index if not exists orders_giver on orders (giver_id);

-- Launch offer: the first number until the end of 31 March 2027 in India, then the second.
create or replace function price_of(p_service text) returns int language sql stable as $$
  select (case p_service when 'auction' then array[499, 999] when 'full' then array[999, 1999] when 'score' then array[299, 499]
    when 'pack3' then array[2299, 4499] when 'pack6' then array[3999, 7499] when 'pack12' then array[6999, 11999] when 'pack25' then array[11999, 19999] end)[case when now() < timestamptz '2027-04-01 00:00+05:30' then 1 else 2 end] $$;
create or replace function off_of(p_service text) returns int language sql stable as $$
  select (case p_service when 'auction' then array[50, 100] when 'full' then array[100, 200] when 'score' then array[30, 50] end)[case when now() < timestamptz '2027-04-01 00:00+05:30' then 1 else 2 end] $$;
create or replace function share_of(p_service text) returns int language sql stable as $$
  select (case p_service when 'auction' then array[75, 150] when 'full' then array[150, 300] when 'score' then array[40, 75] end)[case when now() < timestamptz '2027-04-01 00:00+05:30' then 1 else 2 end] $$;

-- How many events of a package are used or given away.
create or replace function pack_gone(p_pack bigint) returns int language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)::int from orders where pack = p_pack and (auction is not null or tournament is not null or giver_id is not null) $$;

-- A package is one payment with one free order for each event, so an event works like any other plan.
create or replace function pack_events() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.service not like 'pack%' then
    if new.amount = 0 and pg_trigger_depth() = 1 then raise exception 'This event was free for you, so there is no payment to change'; end if;
    return new;
  end if;
  perform 1 from orders where pack = new.id for update;                                               -- nobody can use or take an event in this moment
  if new.status in ('refund_asked', 'rejected') and pack_gone(new.id) > 0 then
    raise exception 'This is possible only before an event of the package is used or given away'; end if;
  if new.status = 'approved' and not exists (select 1 from orders where pack = new.id) then
    insert into orders (owner_id, service, amount, status, pack, decided_at) select new.owner_id, 'full', 0, 'approved', new.id, new.decided_at from generate_series(1, substr(new.service, 5)::int);
  else
    update orders set status = new.status, decided_at = new.decided_at where pack = new.id and auction is null and tournament is null;
  end if;
  return new;
end $$;
drop trigger if exists pack_events on orders;
create trigger pack_events before update of status on orders for each row when (old.status <> new.status) execute function pack_events();

-- ───────────── plans: the same functions as before, now with packages ─────────────
create or replace function my_plans() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  return jsonb_build_object(
    'admin', exists (select 1 from admins where user_id = auth.uid()),
    'must_pay', must_pay(auth.uid()),
    'pay', (select to_jsonb(s) - 'id' from pay_settings s),
    'can', (select jsonb_build_object('auction', count(*) filter (where auction is null and service in ('auction', 'full')), 'tournament', count(*) filter (where service = 'full' and tournament is null), 'score', count(*) filter (where service = 'score' and tournament is null))
            from orders where owner_id = auth.uid() and status = 'approved' and decided_at > now() - interval '1 year'),
    'orders', coalesce((select jsonb_agg(to_jsonb(o) - '{owner_id,partner,share,share_utr,share_at,giver_id,gift}'::text[]
        || jsonb_build_object('until', o.decided_at + interval '1 year', 'gone', pack_gone(o.id), 'note', case when o.giver_id is null then o.note end,
             'giver', case when o.giver_id is not null then coalesce((select name from partners where owner_id = o.giver_id), 'a partner') end) order by o.id desc)
      from orders o where o.owner_id = auth.uid()), '[]'));
end $$;

create or replace function plan_locks(p_owner uuid, p_services text[]) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select must_pay(p_owner) and exists (select 1 from orders where owner_id = p_owner and status = 'approved') and not exists (select 1 from orders where owner_id = p_owner and status = 'approved' and (service = any (p_services) or service like 'pack%')) $$;
create or replace function bought(p_services text[]) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from admins where user_id = auth.uid()) or exists (select 1 from orders where owner_id = auth.uid() and status = 'approved' and (service = any (p_services) or service like 'pack%')) $$;

drop function if exists place_order(text, text, text);                                               -- the website may still send two or three values
create or replace function place_order(p_service text, p_utr text, p_terms text default null, p_code text default null) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare w partners; c text := upper(nullif(trim(p_code), ''));
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from pay_settings) then raise exception 'Payments are not open yet'; end if;
  if price_of(p_service) is null then raise exception 'This service is not on sale yet'; end if;
  if nullif(trim(p_utr), '') is null then raise exception 'Write the 12-digit UTR of your payment'; end if;
  if (select count(*) from orders where owner_id = auth.uid() and status = 'pending') >= 3 then raise exception 'Three payments are already waiting to be checked'; end if;
  if c is not null then
    if off_of(p_service) is null then raise exception 'A partner code works for one event, not for a package'; end if;
    select * into w from partners where code = c and status = 'approved';
    if w.id is null then raise exception 'This partner code does not work. Check it, or leave it empty'; end if;
    if w.owner_id = auth.uid() then raise exception 'You cannot use your own partner code'; end if;
  end if;
  insert into orders (owner_id, service, amount, utr, terms, partner, share)
    values (auth.uid(), p_service, price_of(p_service) - case when w.id is null then 0 else off_of(p_service) end, regexp_replace(p_utr, '\s', '', 'g'), p_terms, w.id, case when w.id is null then 0 else share_of(p_service) end);
end $$;

create or replace function admin_orders() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform only_admin();
  return coalesce((select jsonb_agg(x) from (select to_jsonb(o) - '{owner_id,giver_id,gift}'::text[] || jsonb_build_object('email', u.email, 'partner', w.name, 'phone', c.phone, 'gone', pack_gone(o.id)) x
    from orders o left join auth.users u on u.id = o.owner_id left join contacts c on c.user_id = o.owner_id left join partners w on w.id = o.partner
    where o.amount > 0 order by o.status not in ('pending', 'refund_asked'), o.id desc) y), '[]');
end $$;

-- ───────────── for a partner ─────────────
-- Share: 'wait' until the plan is used, then 'due', then 'paid'. A used plan has no refund, so a paid share is final.
create or replace function share_state(o orders) returns text language sql immutable as $$
  select case when o.share_at is not null then 'paid' when o.status = 'approved' and (o.auction is not null or o.tournament is not null) then 'due' when o.status in ('pending', 'approved') then 'wait' else 'none' end $$;

drop function if exists join_partner(text, text, text, text, text);                                  -- the website may still send five values
create or replace function join_partner(p_name text, p_kind text, p_area text, p_phone text, p_upi text, p_address text default null, p_map text default null) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare w partners;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into w from partners where owner_id = auth.uid();
  if w.status = 'blocked' then raise exception 'This partner account is closed. Contact us'; end if;
  if w.status = 'approved' and trim(p_name) <> w.name then raise exception 'Your organisers see this name. Contact us to change it'; end if;
  insert into partners (owner_id, name, kind, area, phone, upi, address, map) values (auth.uid(), trim(p_name), p_kind, trim(p_area), right(regexp_replace(p_phone, '\D', '', 'g'), 10), nullif(trim(p_upi), ''), nullif(trim(p_address), ''), nullif(trim(p_map), ''))
    on conflict (owner_id) do update set name = excluded.name, kind = excluded.kind, area = excluded.area, phone = excluded.phone, upi = excluded.upi, address = excluded.address, map = excluded.map;
end $$;

create or replace function my_partner() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  return jsonb_build_object(
    'partner', (select to_jsonb(w) - 'owner_id' || case when w.status = 'approved' then '{}'::jsonb else '{"code": null}' end from partners w where w.owner_id = auth.uid()),
    'sales', coalesce((select jsonb_agg(jsonb_build_object('service', o.service, 'at', o.created_at, 'share', o.share, 'state', share_state(o), 'utr', o.share_utr) order by o.id desc)
      from orders o join partners w on w.id = o.partner where w.owner_id = auth.uid() and share_state(o) <> 'none'), '[]'),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'for', case when o.giver_id is not null then o.note end, 'gift', o.gift, 'until', o.decided_at + interval '1 year',
        'state', case when o.auction is not null or o.tournament is not null then 'used' when o.giver_id is null then 'free' when o.gift is not null then 'link' else 'taken' end) order by o.id)
      from orders o where o.amount = 0 and o.status = 'approved' and (o.giver_id = auth.uid() or (o.owner_id = auth.uid() and o.giver_id is null))), '[]'));
end $$;

create or replace function check_code(p_code text) returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare w partners;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into w from partners where code = upper(trim(p_code)) and status = 'approved' and owner_id is distinct from auth.uid();
  return case when w.id is not null then jsonb_build_object('name', w.name) end;
end $$;

-- An event with an open link belongs to nobody, so the giver cannot use it by accident. p_for null = take the link back.
create or replace function gift_event(p_order bigint, p_for text) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare g uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if nullif(trim(p_for), '') is null then
    update orders set owner_id = giver_id, giver_id = null, gift = null, note = null where id = p_order and giver_id = auth.uid() and gift is not null;
    if not found then raise exception 'Somebody already took this event'; end if;
    return null;
  end if;
  update orders set giver_id = owner_id, owner_id = null, gift = gen_random_uuid(), note = left(trim(p_for), 60)
    where id = p_order and owner_id = auth.uid() and giver_id is null and amount = 0 and status = 'approved' and auction is null and tournament is null and decided_at > now() - interval '1 year'
    returning gift into g;
  if g is null then raise exception 'This event is already used or given away, or its year is over'; end if;
  return g;
end $$;

create or replace function take_gift(p_gift uuid) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare o orders;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from orders where gift = p_gift and giver_id = auth.uid()) then raise exception 'This is your own gift link. Send it to your organiser'; end if;
  update orders set owner_id = auth.uid(), gift = null where gift = p_gift and status = 'approved' and decided_at > now() - interval '1 year' returning * into o;
  if o.id is null then raise exception 'This link was already used, or it is not valid any more. Ask the person who sent it'; end if;
  return coalesce((select name from partners where owner_id = o.giver_id), 'a partner');
end $$;

-- ───────────── for the site owner ─────────────
create or replace function admin_partners() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform only_admin();
  return coalesce((select jsonb_agg(to_jsonb(w) - 'owner_id' || jsonb_build_object('email', u.email, 'sales', s.sales, 'wait', s.wait, 'due', s.due, 'paid', s.paid) order by w.status <> 'pending', s.due desc, w.id desc)
    from partners w left join auth.users u on u.id = w.owner_id cross join lateral (
      select count(*) filter (where share_state(o) <> 'none') sales, coalesce(sum(o.share) filter (where share_state(o) = 'wait'), 0) wait, coalesce(sum(o.share) filter (where share_state(o) = 'due'), 0) due, coalesce(sum(o.share) filter (where share_state(o) = 'paid'), 0) paid
      from orders o where o.partner = w.id) s), '[]');
end $$;

create or replace function decide_partner(p_partner bigint, p_ok boolean) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform only_admin();
  update partners set status = case when p_ok then 'approved' else 'blocked' end where id = p_partner;
end $$;

-- p_sum is the amount on the screen: a new sale in the meantime must not be marked as paid.
create or replace function pay_partner(p_partner bigint, p_sum int, p_utr text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare ids bigint[]; total int; u text := regexp_replace(p_utr, '\s', '', 'g');
begin
  perform only_admin();
  if u is null or u !~ '^[0-9]{12}$' then raise exception 'Write the 12-digit UTR of the money you sent'; end if;
  perform 1 from partners where id = p_partner for update;
  select array_agg(o.id), sum(o.share) into ids, total from orders o where o.partner = p_partner and share_state(o) = 'due';
  if total is distinct from p_sum then raise exception 'The amount changed. Load the page again and check it'; end if;
  update orders set share_at = now(), share_utr = u where id = any (ids);
end $$;

create or replace function grant_event(p_partner bigint) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform only_admin();
  insert into orders (owner_id, service, amount, status, decided_at) select owner_id, 'full', 0, 'approved', now() from partners where id = p_partner and status = 'approved' and owner_id is not null;
  if not found then raise exception 'Approve this partner first'; end if;
end $$;

-- ───────────── contact details and offers ─────────────
-- A partner already gave a number and an area, so the form starts with them.
create or replace function my_contact() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  return (select jsonb_build_object('phone', coalesce(c.phone, w.phone), 'city', coalesce(c.city, w.area), 'offers', c.offers_at is not null)
    from (select auth.uid() id) me left join contacts c on c.user_id = me.id left join partners w on w.owner_id = me.id);
end $$;

-- Null keeps the number or city (the partner form sends only the choice), an empty text deletes it.
create or replace function save_contact(p_phone text, p_city text, p_offers boolean) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into contacts as c values (auth.uid(), nullif(right(regexp_replace(p_phone, '\D', '', 'g'), 10), ''), nullif(trim(p_city), ''), case when p_offers then now() end)
    on conflict (user_id) do update set phone = case when p_phone is null then c.phone else excluded.phone end, city = case when p_city is null then c.city else excluded.city end,
      offers_at = case when p_offers then coalesce(c.offers_at, now()) end;
end $$;

-- Only people who said yes.
create or replace function admin_contacts() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform only_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.user_id, 'name', coalesce(w.name, u.raw_user_meta_data->>'full_name'), 'kind', coalesce(w.kind, 'organiser'), 'phone', coalesce(c.phone, w.phone), 'city', coalesce(c.city, w.area), 'email', u.email, 'since', c.offers_at) order by c.offers_at desc)
    from contacts c join auth.users u on u.id = c.user_id left join partners w on w.owner_id = c.user_id where c.offers_at is not null), '[]');
end $$;

-- Somebody answered STOP to a message.
create or replace function stop_offers(p_user uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform only_admin();
  update contacts set offers_at = null where user_id = p_user;
end $$;

revoke execute on function off_of(text), share_of(text), pack_gone(bigint), pack_events(), share_state(orders), place_order(text, text, text, text), join_partner(text, text, text, text, text, text, text), my_partner(), check_code(text), gift_event(bigint, text), take_gift(uuid),
  admin_partners(), decide_partner(bigint, boolean), pay_partner(bigint, int, text), grant_event(bigint), my_contact(), save_contact(text, text, boolean), admin_contacts(), stop_offers(uuid) from public, anon, authenticated;
grant execute on function place_order(text, text, text, text), join_partner(text, text, text, text, text, text, text), my_partner(), check_code(text), gift_event(bigint, text), take_gift(uuid),
  admin_partners(), decide_partner(bigint, boolean), pay_partner(bigint, int, text), grant_event(bigint), my_contact(), save_contact(text, text, boolean), admin_contacts(), stop_offers(uuid) to authenticated;
