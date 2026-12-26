-- The Demo page: one small auction, one small tournament and one small scorecard for every signed-in account, with the customer's own teams and players.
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

-- A demo is small: 2 to 4 teams, exactly 6 players for each team (at most 24), 2 overs. A scorecard has 3 matches; a tournament has 10 (6 league, 2 semi-finals, third place, final).
create or replace function demo_size() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_table_name = 'tournaments' then
    if new.overs > 2 then raise exception 'The free demo has at most 2 overs in each innings'; end if;
  elsif tg_table_name = 'auctions' then
    if (select count(*) from players where auction_id = new.id) <> 6 * (select count(*) from teams where auction_id = new.id) then
      raise exception 'The free demo has exactly 6 players for each team: % for your teams, and you have %', 6 * (select count(*) from teams where auction_id = new.id), (select count(*) from players where auction_id = new.id); end if;
  elsif tg_table_name = 'players' then       -- a late player after the start is a correction
    if (select demo and status = 'setup' from auctions where id = new.auction_id) and (select count(*) from players where auction_id = new.auction_id) > 24 then raise exception 'The free demo has at most 24 players: 6 for each of 4 teams'; end if;
  elsif tg_table_name = 'teams' then
    if (select demo from auctions where id = new.auction_id) and (select count(*) from teams where auction_id = new.auction_id) > 4 then raise exception 'The free demo has at most 4 teams'; end if;
  elsif tg_table_name = 'sides' then
    if (select demo from tournaments where id = new.tournament_id) and (select count(*) from sides where tournament_id = new.tournament_id) > 4 then raise exception 'The free demo has at most 4 teams'; end if;
  elsif tg_table_name = 'members' then
    if (select t.demo from sides d join tournaments t on t.id = d.tournament_id where d.id = new.side_id) and (select count(*) from members where side_id = new.side_id) > 6 then raise exception 'The free demo has exactly 6 players in each team'; end if;
  elsif (select demo and (select count(*) from matches where tournament_id = t.id) > case when only_score then 3 else 10 end from tournaments t where id = new.tournament_id) then
    raise exception 'The free demo has at most % matches', (select case when only_score then 3 else 10 end from tournaments where id = new.tournament_id);
  elsif (select demo from tournaments where id = new.tournament_id) and exists (select 1 from unnest(array[new.side1, new.side2]) s where (select count(*) from members where side_id = s) <> 6) then
    raise exception 'The free demo has exactly 6 players in each team. Add them before you make a match'; end if;
  return new;
end $$;
drop trigger if exists demo_size on tournaments;
create trigger demo_size before insert or update of overs on tournaments for each row when (new.demo) execute function demo_size();
drop trigger if exists demo_size on auctions;
create trigger demo_size before update of status on auctions for each row when (new.demo and old.status = 'setup' and new.status = 'practice') execute function demo_size();
drop trigger if exists demo_size on players;
create trigger demo_size after insert on players for each row execute function demo_size();
drop trigger if exists demo_size on teams;
create trigger demo_size after insert on teams for each row execute function demo_size();
drop trigger if exists demo_size on sides;
create trigger demo_size after insert on sides for each row execute function demo_size();
drop trigger if exists demo_size on members;
create trigger demo_size after insert on members for each row execute function demo_size();
drop trigger if exists demo_size on matches;
create trigger demo_size after insert on matches for each row execute function demo_size();

-- Corrections (late player, replacement, older sale) can be tried in a demo too. Otherwise as in corrections.sql.
create or replace function own_quiet(p_code text, p_reason text) returns auctions language plpgsql security definer set search_path = public, pg_temp as $$
declare a auctions := own(p_code);
begin
  if a.status not in ('live','finished') and not (a.demo and a.status = 'practice') then raise exception 'This is for a real auction that has started. Before that, change the lists directly'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Write the reason'; end if;
  perform close_lot(a);
  if exists (select 1 from lots where auction_id = a.id and status = 'open') then raise exception 'Finish the current player first'; end if;
  return a;
end $$;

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

-- Makes an empty demo: the customer enters the teams and players. The old one of the same kind goes away.
create or replace function start_demo(p_kind text) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare book boolean := p_kind = 'score';
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_kind = 'auction' then
    delete from auctions where owner_id = auth.uid() and demo;
    insert into auctions (owner_id, name, squad, demo) values (auth.uid(), 'Demo auction', 6, true);
  elsif p_kind in ('tournament', 'score') then
    delete from tournaments where owner_id = auth.uid() and demo and only_score = book;
    insert into tournaments (owner_id, name, starts_on, overs, wickets, only_score, demo) values (auth.uid(), case when book then 'Demo scorecard' else 'Demo tournament' end, current_date, 2, 5, book, true);
  else raise exception 'Choose auction, tournament or score'; end if;
  return my_demos() -> p_kind;
end $$;

revoke execute on function demo_auction(), demo_cup(tournaments), demo_limits(), tournament_lock(), demo_stays(), demo_size(), own_quiet(text, text), my_auctions(), my_tournaments(), my_demos(), start_demo(text) from public, anon, authenticated;
grant execute on function my_auctions(), my_tournaments(), my_demos(), start_demo(text) to authenticated;
