-- The Demo page: one sample auction, one sample tournament and one sample scorecard for every signed-in account.
-- A demo always has its limits and never becomes real, so a plan for something else does not lock it.
-- Run after partners.sql; running it again does no harm.

alter table auctions    add column if not exists demo boolean not null default false;
alter table tournaments add column if not exists demo boolean not null default false;
create unique index if not exists auctions_demo on auctions (owner_id) where demo;                       -- one of each kind
create unique index if not exists tournaments_demo on tournaments (owner_id, only_score) where demo;

-- ───────────── the limits: as in free-demo.sql, and always for a demo ─────────────
create or replace function demo_auction() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare a auctions;
begin
  select * into a from auctions where id = new.auction_id;
  if a.status = 'practice' and (a.demo or (must_pay(a.owner_id) and not exists (select 1 from orders where auction = a.code) and not plan_waits(a.owner_id, '{auction,full}')))
     and (select count(*) from players where auction_id = a.id and status = 'placed') >= 6 then
    raise exception 'The free demo ends after 6 sold players. With a plan you can practise the whole auction. Open Plans and payments in your account'; end if;
  return new;
end $$;

create or replace function demo_cup(t tournaments) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select t.demo or (t.status = 'draft' and must_pay(t.owner_id) and not exists (select 1 from orders where tournament = t.code) and not plan_waits(t.owner_id, case when t.only_score then '{score}' else '{full}' end::text[])) $$;

create or replace function demo_limits() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_table_name = 'tournaments' then
    if not new.demo and demo_cup(new) and exists (select 1 from tournaments t where t.owner_id = new.owner_id and not t.demo and demo_cup(t)) then
      raise exception 'The free demo has one private tournament. Choose a plan, or delete the old one first'; end if;
  elsif tg_table_name = 'helpers' then
    if (select demo_cup(t) from tournaments t where t.id = new.tournament_id) then raise exception 'Helpers need a plan. The free demo is only for you'; end if;
  elsif new.kind not in ('retire', 'end') and (select demo_cup(t) from tournaments t join matches m on m.tournament_id = t.id where m.id = new.match_id)
        and (select b from innings_total(new.match_id, new.innings)) >= 12 then
    raise exception 'The free demo ends after 2 overs in each innings. To try the second innings, press End this innings now under More'; end if;
  return new;
end $$;

create or replace function tournament_lock() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.demo then return new; end if;
  if tg_table_name = 'auctions' then
    if plan_locks(new.owner_id, '{auction,full}') then raise exception 'Your plan is Scorecard only. Auctions open with the Auction or Full tournament plan'; end if;
  elsif new.only_score then
    if plan_locks(new.owner_id, '{score,full}') then raise exception 'Your plan does not have scorecards. They open with the Scorecard or Full tournament plan'; end if;
  elsif plan_locks(new.owner_id, '{full}') then raise exception 'Your plan does not have tournaments. They open with the Full tournament plan'; end if;
  return new;
end $$;

-- A demo must never use up a paid plan. a_: before the triggers that take the plan.
create or replace function demo_stays() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin raise exception 'A demo stays a demo. Make a new event under My events for the real one'; end $$;
drop trigger if exists a_demo_stays on auctions;
create trigger a_demo_stays before update of status on auctions for each row when (new.demo and new.status in ('live', 'finished')) execute function demo_stays();
drop trigger if exists a_demo_stays on tournaments;
create trigger a_demo_stays before update of status on tournaments for each row when (new.demo and new.status <> 'draft') execute function demo_stays();

-- ───────────── the organiser's own lists: without the demos ─────────────
create or replace function my_auctions() returns setof jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('code', code, 'name', name, 'event_at', event_at, 'status', status)
  from auctions where owner_id = auth.uid() and not demo order by id desc
$$;
create or replace function my_tournaments() returns setof jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('code', code, 'name', name, 'starts_on', starts_on, 'status', status, 'role', my_role(t)) from tournaments t
  where not demo and (owner_id = auth.uid() or id in (select tournament_id from helpers where user_id = auth.uid())) order by id desc
$$;

-- ───────────── the Demo page ─────────────
create or replace function my_demos() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  return jsonb_build_object(
    'auction', (select jsonb_build_object('code', code) from auctions where owner_id = auth.uid() and demo),
    'tournament', (select jsonb_build_object('code', code) from tournaments where owner_id = auth.uid() and demo and not only_score),
    'score', (select jsonb_build_object('code', code, 'match', (select min(id) from matches where tournament_id = t.id)) from tournaments t where owner_id = auth.uid() and demo and only_score));
end $$;

-- Makes a fresh demo with invented teams and players; the old one of the same kind goes away.
create or replace function start_demo(p_kind text) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  sides_ text[] := '{Green Warriors,Blue Strikers,Red Rockets,Golden Eagles}'; captains text[] := '{Nikhil Sawant,Farhan Shaikh,Tejas Kulkarni,Joel Fernandes}';
  roles text[] := '{Batter,Bowler,All-rounder,Wicketkeeper}';
  names text[] := '{Aarav Mhatre,Vivek Nair,Sameer Khot,Dinesh Pillai,Rohan Bhosle,Imran Pathan,Kiran Salvi,Manoj Tandel,Ajay Gurav,Prakash Rane,Sunil Desai,Harsh Vora,Omkar Patil,Yash Chavan,Ritesh Naik,Lalit Joshi,Ganesh More,Abhay Kamat,Mihir Dalvi,Nitin Parab,Akash Dubey,Deepak Menon,Varun Sethi,Umesh Kadam}';
  a auctions; t tournaments; book boolean := p_kind = 'score'; s bigint;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_kind = 'auction' then
    delete from auctions where owner_id = auth.uid() and demo;
    insert into auctions (owner_id, name, squad, demo) values (auth.uid(), 'Demo auction', 6, true) returning * into a;
    insert into teams (auction_id, name, captain) select a.id, sides_[i], captains[i] from generate_series(1, 4) i order by i;
    insert into players (auction_id, name, grp, role) select a.id, names[i], chr(65 + (i - 1) / 8), roles[1 + (i - 1) % 4] from generate_series(1, 24) i;
    perform start_auction(a.code, true);
  elsif p_kind in ('tournament', 'score') then
    delete from tournaments where owner_id = auth.uid() and demo and only_score = book;
    insert into tournaments (owner_id, name, place, starts_on, ends_on, overs, wickets, only_score, demo)
      values (auth.uid(), case when book then 'Demo scorecard' else 'Demo tournament' end, 'Society ground', current_date, current_date, 2, 5, book, true) returning * into t;
    for i in 1 .. case when book then 2 else 4 end loop
      insert into sides (tournament_id, name, captain) values (t.id, sides_[i], captains[i]) returning id into s;
      insert into members (side_id, name, role) select s, names[(i - 1) * 6 + k], roles[1 + (k - 1) % 4] from generate_series(1, 6) k order by k;
    end loop;
    insert into matches (tournament_id, side1, side2, at, venue)
      select t.id, x.id, y.id, date_trunc('hour', now()) + interval '1 hour' * row_number() over (order by y.id - x.id, x.id), 'Society ground' from sides x join sides y on y.id > x.id where x.tournament_id = t.id and y.tournament_id = t.id;
    insert into lineups select m.id, b.id from matches m join members b on b.side_id in (m.side1, m.side2) where m.tournament_id = t.id;
  else raise exception 'Choose auction, tournament or score'; end if;
  return my_demos() -> p_kind;
end $$;

revoke execute on function demo_auction(), demo_cup(tournaments), demo_limits(), tournament_lock(), demo_stays(), my_auctions(), my_tournaments(), my_demos(), start_demo(text) from public, anon, authenticated;
grant execute on function my_auctions(), my_tournaments(), my_demos(), start_demo(text) to authenticated;
