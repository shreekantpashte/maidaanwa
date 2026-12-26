-- The public list on the Watch page: only events whose organiser switched it on. Everything else stays "only with the link".
-- Run after demos.sql; running it again does no harm.

-- false = only with the link (the start), true = in the list, null = taken out by the site owner: the organiser cannot switch it on again
alter table auctions    add column if not exists listed boolean default false;
alter table tournaments add column if not exists listed boolean default false;

create or replace function set_listed(p_code text, p_on boolean) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare boss boolean := exists (select 1 from admins where user_id = auth.uid()); a auctions; t tournaments;
begin
  select * into a from auctions where code = p_code for update;
  select * into t from tournaments where code = p_code for update;
  if auth.uid() is null or coalesce(a.owner_id, t.owner_id) is null or (coalesce(a.owner_id, t.owner_id) <> auth.uid() and (not boss or p_on)) then raise exception 'This event is not yours'; end if;
  if coalesce(a.owner_id, t.owner_id) <> auth.uid() then
    update auctions set listed = null where id = a.id; update tournaments set listed = null where id = t.id; return; end if;
  if coalesce(a.demo, t.demo) then raise exception 'A demo is private'; end if;
  if p_on and (a.id is not null and a.listed is null or t.id is not null and t.listed is null) then raise exception 'The site owner took this event out of the list'; end if;
  -- a tournament cannot be published without a plan, but an auction has a public link from its first day
  if p_on and a.id is not null and must_pay(a.owner_id) and not exists (select 1 from orders where auction = a.code) and not plan_waits(a.owner_id, '{auction,full}') then
    raise exception 'This needs a plan. Open Plans and payments in your account'; end if;
  update auctions set listed = coalesce(p_on, false) where id = a.id and listed is not null;
  update tournaments set listed = coalesce(p_on, false) where id = t.id and listed is not null;
end $$;

-- Names, dates, places and scores only: no player names, no photos, no organiser.
-- An event nobody finished moves away by itself: an auction 12 hours after its last step, a tournament one day after its last day.
create or replace function public_events() returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  with day as (select (now() at time zone 'Asia/Kolkata')::date d), e as (
    select a.code, 'auction' kind, a.name, null::text place, coalesce((a.event_at at time zone 'Asia/Kolkata')::date, case when a.status in ('live', 'finished') then (a.created_at at time zone 'Asia/Kolkata')::date end) starts, null::date ends, a.event_at at,
      case when a.status in ('setup', 'practice') then 'upcoming' when a.status = 'live' and exists (select 1 from log where auction_id = a.id and at > now() - interval '12 hours') then 'live' else 'finished' end state,
      (select count(*) from teams where auction_id = a.id) teams, null::text champion, '[]'::jsonb matches
    from auctions a where a.listed and not a.demo
    union all
    select t.code, case when t.only_score then 'score' else 'tournament' end, t.name, t.place, t.starts_on, t.ends_on, null,
      case when t.status = 'upcoming' then 'upcoming' when t.status = 'live' and coalesce(t.ends_on, day.d) >= day.d - 1 then 'live' else 'finished' end,
      (select count(*) from sides where tournament_id = t.id), (select d.name from matches m join sides d on d.id = m.winner where m.tournament_id = t.id and m.stage = 'final' limit 1),
      case when t.status = 'live' then (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'balls', m.balls, 'name1', x.name, 'name2', y.name, 'r1', m.r1, 'w1', m.w1, 'b1', m.b1, 'r2', m.r2, 'w2', m.w2, 'b2', m.b2) order by m.id), '[]')
        from matches m join sides x on x.id = m.side1 join sides y on y.id = m.side2 where m.tournament_id = t.id and m.status = 'live') else '[]' end
    from tournaments t, day where t.listed and not t.demo and t.status <> 'draft')
  select jsonb_build_object('admin', exists (select 1 from admins where user_id = auth.uid()), 'events', coalesce(jsonb_agg(to_jsonb(s) - 'n' order by s.n), '[]')) from (
    select e.*, row_number() over (partition by state order by case state when 'upcoming' then starts - day.d else day.d - starts end nulls last, code) n from e, day
    where state <> 'upcoming' or starts is null or starts >= day.d - 7) s where n <= 50      -- shortcut: the first 50 of each part, add pages when there are more
$$;

revoke execute on function set_listed(text, boolean), public_events() from public, anon, authenticated;
grant execute on function set_listed(text, boolean) to authenticated;
grant execute on function public_events() to anon, authenticated;
