-- Ball-by-ball scoring, and the "Scorecard only" plan.
-- Run after corrections.sql; running it again does no harm.

alter table matches add column if not exists balls int not null default 0;             -- how many balls are recorded; 0 = the score is typed
alter table tournaments add column if not exists only_score boolean not null default false;   -- made with the scorecard plan: no knockout rounds, no table

create table if not exists balls (
  id          bigint generated always as identity primary key,
  match_id    bigint not null references matches on delete cascade,
  innings     int not null check (innings in (1, 2)),
  striker     bigint not null constraint balls_striker references members,
  non_striker bigint constraint balls_non_striker references members,                  -- null = the last batter bats alone
  bowler      bigint not null constraint balls_bowler references members,
  bat         int not null default 0 check (bat between 0 and 7),                      -- runs of the batter
  kind        text not null default '',                                                -- 'retire' and 'end' are not balls, but they are undone like one
  extra       int not null default 0 check (extra between 0 and 7),                    -- all extra runs of this ball, with the wide or no ball itself
  wicket      text,
  out_id      bigint constraint balls_out references members,
  fielder     bigint constraint balls_fielder references members,
  at          timestamptz not null default clock_timestamp(),
  constraint ball_batters check (striker is distinct from non_striker)
);
alter table balls drop constraint if exists balls_kind_check, drop constraint if exists balls_wicket_check, drop constraint if exists ball_runs, drop constraint if exists ball_wicket;
alter table balls
  add constraint balls_kind_check check (kind in ('', 'wide', 'noball', 'bye', 'legbye', 'nbbye', 'nblegbye', 'retire', 'end')),
  add constraint balls_wicket_check check (wicket in ('bowled', 'caught', 'lbw', 'stumped', 'runout', 'hitwicket', 'obstruct', 'hurt', 'retired')),   -- hurt is not a wicket: the batter may come back
  add constraint ball_runs check (case when kind in ('', 'retire', 'end') then extra = 0 and (kind = '' or bat = 0) when kind = 'noball' then extra = 1 when kind in ('nbbye', 'nblegbye') then extra >= 2 and bat = 0 else extra >= 1 and bat = 0 end),
  add constraint ball_wicket check ((wicket is null) = (out_id is null) and (kind = 'retire') = coalesce(wicket in ('hurt', 'retired'), false) and (kind <> 'end' or wicket is null)
    and (wicket is null or out_id = striker or (wicket in ('runout', 'obstruct', 'hurt', 'retired') and out_id is not distinct from non_striker))
    and (wicket is null or wicket in ('runout', 'obstruct', 'hurt', 'retired') or (kind = '' and bat = 0) or (kind = 'wide' and wicket in ('stumped', 'hitwicket'))));
alter table matches add column if not exists pause text check (length(pause) <= 40);    -- "Rain", "Drinks": shown to everyone until the next ball
create index if not exists balls_match on balls (match_id, id);
create index if not exists balls_striker_i on balls (striker);
create index if not exists balls_non_striker_i on balls (non_striker);
create index if not exists balls_bowler_i on balls (bowler);
create index if not exists balls_out_i on balls (out_id);
create index if not exists balls_fielder_i on balls (fielder);
alter table balls enable row level security;           -- no policies on purpose

create or replace function innings_total(p_match bigint, p_innings int, out r int, out w int, out b int) language sql stable security definer set search_path = public, pg_temp as $$
  select sum(bat + extra)::int, (count(wicket) filter (where wicket <> 'hurt'))::int, (count(*) filter (where kind in ('', 'bye', 'legbye')))::int from balls where match_id = p_match and innings = p_innings $$;

-- While balls are recorded, the score of a match is always their sum.
create or replace function match_from_balls() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare x record; y record; f boolean := new.bat_first = new.side1;
begin
  if new.balls = 0 then return new; end if;
  if new.bat_first is distinct from old.bat_first and old.balls > 0 then raise exception 'The team that bats first cannot change after the first ball'; end if;
  if new.status = 'scheduled' then raise exception 'This match has a ball-by-ball record. Delete that record first'; end if;
  if new.status = 'no_result' then return new; end if;
  select * into x from innings_total(new.id, 1); select * into y from innings_total(new.id, 2);
  if y.r is null then y.w := null; y.b := null; end if;
  if new.status = 'done' and (new.r1, new.w1, new.b1, new.r2, new.w2, new.b2) is distinct from
      (case when f then x.r else y.r end, case when f then x.w else y.w end, case when f then x.b else y.b end, case when f then y.r else x.r end, case when f then y.w else x.w end, case when f then y.b else x.b end) then
    raise exception 'This match is scored ball by ball. Correct the balls on the scoring page'; end if;
  if f then new.r1 := x.r; new.w1 := x.w; new.b1 := x.b; new.r2 := y.r; new.w2 := y.w; new.b2 := y.b;
  else new.r1 := y.r; new.w1 := y.w; new.b1 := y.b; new.r2 := x.r; new.w2 := x.w; new.b2 := x.b; end if;
  return new;
end $$;
drop trigger if exists match_from_balls on matches;
create trigger match_from_balls before update on matches for each row execute function match_from_balls();

create or replace function sync_match(p_match bigint) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare n int := (select count(*) from balls where match_id = p_match);
begin
  if n > 0 then update matches set balls = n, status = 'live', pause = null where id = p_match;
  else update matches set balls = 0, r1 = null, w1 = null, b1 = null, r2 = null, w2 = null, b2 = null where id = p_match; end if;
end $$;

-- The match for somebody who may score it, and still open.
create or replace function open_match(t tournaments, p_match bigint) returns matches language plpgsql stable security definer set search_path = public, pg_temp as $$
declare m matches;
begin
  select * into m from matches where id = p_match and tournament_id = t.id;
  if not found then raise exception 'No such match'; end if;
  if m.status in ('done', 'no_result') then raise exception 'This match is finished. To correct it, set its status to Live first'; end if;
  return m;
end $$;

-- p: {"innings","striker","non_striker","bowler","bat","kind","extra","wicket","out_id","fielder"}
-- p_after: the last ball the scorer has seen, so a double press or a second phone never adds a ball twice.
create or replace function score_ball(p_code text, p_match bigint, p_after bigint, p jsonb) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code, '{owner,admin,scorer}'); m matches := open_match(t, p_match); n balls; bats bigint; bowls bigint; x record; first record;
begin
  if (select max(id) from balls where match_id = m.id) is distinct from p_after then raise exception 'The score has changed. Check the last ball, then try again'; end if;
  if m.balls = 0 and (m.r1 is not null or m.r2 is not null) then raise exception 'This match already has a typed score. Set it to "Not started" first'; end if;
  if m.bat_first is null then raise exception 'Enter who bats first'; end if;
  n := jsonb_populate_record(null::balls, p);
  bats := case when (n.innings = 1) = (m.bat_first = m.side1) then m.side1 else m.side2 end; bowls := m.side1 + m.side2 - bats;
  if n.kind is distinct from 'end' and (exists (select 1 from unnest(array[n.striker, n.non_striker]) i where i is not null and not exists (select 1 from lineups l join members b on b.id = l.member_id where l.match_id = m.id and b.id = i and b.side_id = bats))
     or not exists (select 1 from lineups l join members b on b.id = l.member_id where l.match_id = m.id and b.id = n.bowler and b.side_id = bowls)
     or (n.fielder is not null and not exists (select 1 from members where id = n.fielder and side_id = bowls))) then raise exception 'This player is not in the playing team'; end if;
  if n.kind is distinct from 'end' and exists (select 1 from balls where match_id = m.id and innings = n.innings and wicket <> 'hurt' and out_id in (n.striker, n.non_striker)) then raise exception 'This batter is already out'; end if;
  if n.innings = 1 and exists (select 1 from balls where match_id = m.id and innings = 2) then raise exception 'The second innings has started'; end if;
  select * into x from innings_total(m.id, n.innings); select * into first from innings_total(m.id, 1);
  if n.innings = 2 and first.r is null then raise exception 'Score the first innings first'; end if;
  if x.w >= t.wickets or x.b >= t.overs * 6 or (n.innings = 2 and x.r > first.r) or exists (select 1 from balls where match_id = m.id and innings = n.innings and kind = 'end') then raise exception 'This innings is over'; end if;
  insert into balls (match_id, innings, striker, non_striker, bowler, bat, kind, extra, wicket, out_id, fielder)
    values (m.id, n.innings, n.striker, n.non_striker, n.bowler, coalesce(n.bat, 0), coalesce(n.kind, ''), coalesce(n.extra, 0), n.wicket, n.out_id, n.fielder);
  perform sync_match(m.id);
end $$;

create or replace function undo_ball(p_code text, p_match bigint, p_ball bigint) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code, '{owner,admin,scorer}'); m matches := open_match(t, p_match);
begin
  if (select max(id) from balls where match_id = m.id) is distinct from p_ball then raise exception 'The score has changed. Check the last ball, then try again'; end if;
  delete from balls where id = p_ball;
  perform sync_match(m.id);
end $$;

create or replace function set_break(p_code text, p_match bigint, p_text text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code, '{owner,admin,scorer}'); m matches := open_match(t, p_match);
begin update matches set pause = nullif(trim(p_text), '') where id = m.id; end $$;

-- Back to a typed score. Not for a scorer.
create or replace function delete_balls(p_code text, p_match bigint) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code); m matches := open_match(t, p_match);
begin
  delete from balls where match_id = m.id;
  perform sync_match(m.id);
end $$;

-- One match with both squads and every ball: for the scoring page and the public scorecard.
create or replace function match_card(p_code text, p_match bigint) returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('role', my_role(t),
    'tournament', jsonb_build_object('name', t.name, 'overs', t.overs, 'wickets', t.wickets, 'status', t.status),
    'match', to_jsonb(m) - 'tournament_id',
    'sides', (select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'members', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.id), '[]') from members b where b.side_id = d.id)) order by d.id = m.side2)
              from sides d where d.id in (m.side1, m.side2)),
    'players', (select coalesce(jsonb_agg(member_id order by member_id), '[]') from lineups where match_id = m.id),
    'balls', (select coalesce(jsonb_agg(to_jsonb(b) - 'match_id' - 'at' order by b.id), '[]') from balls b where b.match_id = m.id))
  from tournaments t join matches m on m.tournament_id = t.id where t.code = p_code and m.id = p_match and (t.status <> 'draft' or my_role(t) is not null)
$$;

-- ───────────── the "Scorecard only" plan ─────────────
alter table orders drop constraint if exists orders_service_check;
alter table orders add constraint orders_service_check check (service in ('auction', 'full', 'score') or service ~ '^pack[0-9]+$');       -- pack…: partners.sql

create or replace function price_of(p_service text) returns int language sql immutable as $$      -- same numbers as src/lib/plans.ts; a test compares them
  select case p_service when 'auction' then 999 when 'full' then 1999 when 'score' then 499 end $$;

create or replace function use_plan() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare want text;
begin
  if not must_pay(new.owner_id) then return new; end if;
  if tg_table_name = 'auctions' then
    update orders set auction = new.code where id = (select id from orders where owner_id = new.owner_id and status = 'approved' and decided_at > now() - interval '1 year' and auction is null and service in ('auction', 'full')
      order by service, id limit 1 for update);        -- 'auction' before 'full'
  else
    if exists (select 1 from orders where tournament = new.code) then return new; end if;                -- hidden and published again
    want := case when new.only_score then 'score' else 'full' end;
    update orders set tournament = new.code where id = (select id from orders where owner_id = new.owner_id and status = 'approved' and decided_at > now() - interval '1 year' and service = want and tournament is null
      order by id limit 1 for update);
  end if;
  if not found then raise exception 'This needs a plan. Setting up and practice stay free. Open Plans and payments in your account'; end if;
  return new;
end $$;

create or replace function my_plans() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  return jsonb_build_object(
    'admin', exists (select 1 from admins where user_id = auth.uid()),
    'must_pay', must_pay(auth.uid()),
    'pay', (select to_jsonb(s) - 'id' from pay_settings s),
    'can', (select jsonb_build_object('auction', count(*) filter (where auction is null and service <> 'score'), 'tournament', count(*) filter (where service = 'full' and tournament is null), 'score', count(*) filter (where service = 'score' and tournament is null))
            from orders where owner_id = auth.uid() and status = 'approved' and decided_at > now() - interval '1 year'),
    'orders', coalesce((select jsonb_agg(to_jsonb(o) - 'owner_id' || jsonb_build_object('until', o.decided_at + interval '1 year') order by o.id desc) from orders o where o.owner_id = auth.uid()), '[]'));
end $$;

-- Who paid for something else only. Before any payment everyone may prepare everything.
create or replace function plan_locks(p_owner uuid, p_services text[]) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select must_pay(p_owner) and exists (select 1 from orders where owner_id = p_owner and status = 'approved') and not exists (select 1 from orders where owner_id = p_owner and status = 'approved' and service = any (p_services)) $$;

create or replace function tournament_lock() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_table_name = 'auctions' then
    if plan_locks(new.owner_id, '{auction,full}') then raise exception 'Your plan is Scorecard only. Auctions open with the Auction or Full tournament plan'; end if;
  elsif new.only_score then
    if plan_locks(new.owner_id, '{score,full}') then raise exception 'Your plan does not have scorecards. They open with the Scorecard or Full tournament plan'; end if;
  elsif plan_locks(new.owner_id, '{full}') then raise exception 'Your plan does not have tournaments. They open with the Full tournament plan'; end if;
  return new;
end $$;
drop trigger if exists auction_lock on auctions;
create trigger auction_lock before insert on auctions for each row execute function tournament_lock();

create or replace function create_scorebook(p_name text) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if (select count(*) from tournaments where owner_id = auth.uid()) >= 20 then raise exception 'At most 20 tournaments. Delete an old one first'; end if;
  insert into tournaments (owner_id, name, only_score) values (auth.uid(), trim(p_name), true) returning code into c;
  return c;
end $$;

create or replace function scorebook_rules() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.stage <> 'group' and exists (select 1 from tournaments where id = new.tournament_id and only_score) then raise exception 'Knockout rounds are part of the Full tournament plan'; end if;
  return new;
end $$;
drop trigger if exists scorebook_rules on matches;
create trigger scorebook_rules before insert on matches for each row execute function scorebook_rules();

-- Help and guides: each plan opens its own part. false = auction, true = tournament (used by the rule for the PDF files).
create or replace function bought(p_services text[]) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from admins where user_id = auth.uid()) or exists (select 1 from orders where owner_id = auth.uid() and status = 'approved' and service = any (p_services)) $$;
create or replace function has_plan(p_full boolean) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select bought(case when p_full then '{full}' else '{auction,full}' end::text[]) $$;

alter table help_topics drop constraint if exists help_topics_area_check;
alter table help_topics add constraint help_topics_area_check check (area in ('auction', 'tournament', 'score'));

create or replace function help_list() returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('paid', bought('{auction,full,score}'), 'full', 'tournament' = any (a.areas), 'areas', to_jsonb(a.areas), 'count', (select count(*) from help_topics),
    'contact', (select contact from pay_settings where bought('{auction,full,score}')),
    'topics', coalesce((select jsonb_agg(to_jsonb(h) order by h.id) from help_topics h where h.area = any (a.areas)), '[]'))
  from (select array_remove(array[case when bought('{auction,full}') then 'auction' end, case when bought('{full}') then 'tournament' end, case when bought('{score,full}') then 'score' end], null) areas) a $$;

drop policy if exists "guides for paid plans" on storage.objects;
create policy "guides for paid plans" on storage.objects for select to authenticated using (bucket_id = 'guides'
  and ((name = 'auction-guide.pdf' and public.bought('{auction,full}')) or (name = 'tournament-guide.pdf' and public.bought('{full}')) or (name = 'score-guide.pdf' and public.bought('{score,full}'))));

-- ───────────── who may call what ─────────────
revoke all on balls from public, anon, authenticated;
revoke execute on function innings_total(bigint, int), match_from_balls(), sync_match(bigint), open_match(tournaments, bigint), score_ball(text, bigint, bigint, jsonb), undo_ball(text, bigint, bigint), set_break(text, bigint, text), delete_balls(text, bigint), match_card(text, bigint),
  plan_locks(uuid, text[]), create_scorebook(text), scorebook_rules(), bought(text[]) from public, anon, authenticated;
grant execute on function match_card(text, bigint) to anon, authenticated;
grant execute on function score_ball(text, bigint, bigint, jsonb), undo_ball(text, bigint, bigint), set_break(text, bigint, text), delete_balls(text, bigint), create_scorebook(text), bought(text[]) to authenticated;
