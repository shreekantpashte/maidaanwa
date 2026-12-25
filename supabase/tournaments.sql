-- Tournaments: teams, squads, fixtures, results and points table.
-- Run ONCE, after schema.sql, in the same project. Same idea: no table access, only the functions granted at the bottom.

create table tournaments (
  id         bigint generated always as identity primary key,
  code       text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),  -- public, in the link
  owner_id   uuid not null references auth.users on delete cascade,
  name       text not null check (length(trim(name)) between 3 and 60),
  place      text check (length(place) <= 100),
  about      text check (length(about) <= 1000),
  starts_on  date,
  ends_on    date,
  status     text not null default 'draft' check (status in ('draft','upcoming','live','completed')),   -- only the organiser sees a draft
  groups     int not null default 1 check (groups in (0, 1, 2, 4)),   -- 0 = knockout only, 1 = one league
  overs      int not null default 20 check (overs between 1 and 50),
  wickets    int not null default 10 check (wickets between 1 and 10), -- wickets that make a team all out
  pts_win    int not null default 2 check (pts_win between 1 and 10),
  pts_tie    int not null default 1 check (pts_tie between 0 and 10),  -- tie or no result
  auction    text,                                                     -- code of the auction the teams came from
  pic        picture,
  created_at timestamptz not null default now(),
  constraint tournament_dates check (ends_on >= starts_on)
);
create index tournaments_owner on tournaments (owner_id);

create table sides (                                   -- the teams of a tournament ("teams" are the teams of an auction)
  id            bigint generated always as identity primary key,
  tournament_id bigint not null references tournaments on delete cascade,
  name          text not null check (length(trim(name)) between 2 and 40),
  captain       text check (length(captain) <= 60),
  grp           text not null default 'A' check (grp ~ '^[A-D]$'),
  pic           picture
);
create unique index sides_name on sides (tournament_id, lower(trim(name)));

create table members (                                 -- squad
  id      bigint generated always as identity primary key,
  side_id bigint not null references sides on delete cascade,
  name    text not null check (length(trim(name)) between 2 and 60),
  role    text check (length(role) <= 40),
  pic     picture
);
create unique index members_name on members (side_id, lower(trim(name)));

create table matches (
  id            bigint generated always as identity primary key,
  tournament_id bigint not null references tournaments on delete cascade,
  stage         text not null default 'group' check (stage in ('group','quarter','semi','third','final')),
  side1         bigint not null constraint match_side1 references sides,
  side2         bigint not null constraint match_side2 references sides,
  at            timestamptz,
  venue         text check (length(venue) <= 100),
  status        text not null default 'scheduled' check (status in ('scheduled','live','done','no_result')),
  toss_winner   bigint references sides,
  bat_first     bigint references sides,
  umpires       text check (length(umpires) <= 100),
  r1 int check (r1 between 0 and 999), w1 int check (w1 >= 0), b1 int check (b1 >= 0),   -- runs, wickets, balls faced by side1
  r2 int check (r2 between 0 and 999), w2 int check (w2 >= 0), b2 int check (b2 >= 0),
  winner        bigint references sides,               -- null = tie or no result
  best          text check (length(best) <= 60),       -- player of the match
  note          text check (length(note) <= 200),
  constraint two_sides check (side1 <> side2)
);
create index matches_tournament on matches (tournament_id, at);
create index matches_side1 on matches (side1);
create index matches_side2 on matches (side2);

create table lineups (                                 -- who plays in a match
  match_id  bigint not null references matches on delete cascade,
  member_id bigint not null references members on delete cascade,
  primary key (match_id, member_id)
);
create index lineups_member on lineups (member_id);

create table changes (                                 -- every final result and every later correction, visible to all
  id       bigint generated always as identity primary key,
  match_id bigint not null references matches on delete cascade,
  at       timestamptz not null default clock_timestamp(),
  by_role  text not null,
  by_user  uuid,                                       -- for the owner's questions later; never sent to a browser
  now      jsonb not null
);
create index changes_match on changes (match_id);

create table helpers (                                 -- co-organisers and scorers; the link is used once, with a Google account
  id            bigint generated always as identity primary key,
  tournament_id bigint not null references tournaments on delete cascade,
  name          text not null check (length(trim(name)) between 2 and 60),
  role          text not null check (role in ('admin','scorer')),
  token         uuid not null unique default gen_random_uuid(),
  user_id       uuid references auth.users on delete cascade,
  created_at    timestamptz not null default now(),
  constraint helpers_user unique (tournament_id, user_id)
);
create index helpers_by_user on helpers (user_id);

create table news (                                    -- announcements, for everybody or for one team; all are public
  id            bigint generated always as identity primary key,
  tournament_id bigint not null references tournaments on delete cascade,
  side_id       bigint references sides on delete cascade,
  at            timestamptz not null default clock_timestamp(),
  body          text not null check (length(trim(body)) between 2 and 500)
);
create index news_tournament on news (tournament_id, id);
create index news_side on news (side_id);

alter table news        enable row level security;
alter table lineups     enable row level security;
alter table changes     enable row level security;
alter table helpers     enable row level security;
alter table tournaments enable row level security;
alter table sides       enable row level security;
alter table members     enable row level security;
alter table matches     enable row level security;     -- no policies on purpose

-- ───────────── internal helpers ─────────────

-- owner, admin (co-organiser), scorer, or null for everybody else
create function my_role(t tournaments) returns text language sql stable security definer set search_path = public, pg_temp as $$
  select case when t.owner_id = auth.uid() then 'owner' else (select role from helpers where tournament_id = t.id and user_id = auth.uid()) end
$$;

-- The tournament, locked, if the caller has one of these roles.
create function own_t(p_code text, p_roles text[] default '{owner,admin}') returns tournaments language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments; r text;
begin
  select * into t from tournaments where code = p_code for update;
  r := my_role(t);
  if r = any (p_roles) then return t; end if;
  if r is not null then raise exception 'Only the % can do this', case when p_roles = '{owner}' then 'owner' else 'organiser' end; end if;
  raise exception 'This tournament is not yours';
end $$;

create function stage_no(s text) returns int language sql immutable as
$$ select case s when 'group' then 0 when 'quarter' then 1 when 'semi' then 2 else 3 end $$;

-- Net Run Rate = runs scored per over minus runs given per over. A team that is all out counts as having used all its overs.
create function standings(t tournaments) returns setof jsonb language sql stable security definer set search_path = public, pg_temp as $$
  with g as (select m.*, case when w1 >= t.wickets then t.overs * 6 else b1 end f1, case when w2 >= t.wickets then t.overs * 6 else b2 end f2
             from matches m where tournament_id = t.id and stage = 'group' and status in ('done','no_result')),
  x as (select side1 s, status, winner, r1 rf, f1 bf, r2 ra, f2 ba from g union all select side2, status, winner, r2, f2, r1, f1 from g),
  y as (select d.id, d.name, d.grp, count(x.s)::int played,
          count(*) filter (where x.winner = d.id)::int won,
          count(*) filter (where x.winner <> d.id)::int lost,
          count(*) filter (where x.status = 'done' and x.winner is null)::int tied,
          count(*) filter (where x.status = 'no_result')::int none,
          coalesce(round(6.0 * sum(rf) filter (where status = 'done') / nullif(sum(bf) filter (where status = 'done'), 0)
                       - 6.0 * sum(ra) filter (where status = 'done') / nullif(sum(ba) filter (where status = 'done'), 0), 3), 0) nrr
        from sides d left join x on x.s = d.id where d.tournament_id = t.id group by d.id)
  select to_jsonb(y) || jsonb_build_object('pts', won * t.pts_win + (tied + none) * t.pts_tie) from y
  order by grp, won * t.pts_win + (tied + none) * t.pts_tie desc, nrr desc, won desc, name
$$;

-- ───────────── public ─────────────

create function tournament_state(p_code text) returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'role', my_role(t),
    'tournament', to_jsonb(t) - 'id' - 'owner_id' - 'created_at' - 'pic',
    'sides', (select coalesce(jsonb_agg(to_jsonb(d) - 'tournament_id' - 'pic' || jsonb_build_object('members',
                (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'role', m.role) order by m.id), '[]') from members m where m.side_id = d.id)) order by d.grp, d.id), '[]')
              from sides d where d.tournament_id = t.id),
    'matches', (select coalesce(jsonb_agg(to_jsonb(m) - 'tournament_id' || jsonb_build_object(
                  'players', (select coalesce(jsonb_agg(member_id order by member_id), '[]') from lineups where match_id = m.id),
                  'changes', (select coalesce(jsonb_agg(jsonb_build_object('at', at, 'by', by_role, 'now', now) order by id), '[]') from changes where match_id = m.id)) order by stage_no(m.stage), m.at nulls last, m.id), '[]') from matches m where m.tournament_id = t.id),
    'news', (select coalesce(jsonb_agg(to_jsonb(w) - 'tournament_id' order by w.id desc), '[]') from (select * from news where tournament_id = t.id order by id desc limit 50) w),
    'table', (select coalesce(jsonb_agg(s), '[]') from standings(t) s))
  from tournaments t where t.code = p_code and (t.status <> 'draft' or t.owner_id = auth.uid())
$$;

create function tournament_pics(p_code text) returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('tournament', t.pic,
    'sides', (select coalesce(jsonb_object_agg(id, pic), '{}') from sides where tournament_id = t.id and pic is not null),
    'members', (select coalesce(jsonb_object_agg(m.id, m.pic), '{}') from members m join sides d on d.id = m.side_id where d.tournament_id = t.id and m.pic is not null))
  from tournaments t where t.code = p_code and (t.status <> 'draft' or t.owner_id = auth.uid())
$$;

-- ───────────── organiser ─────────────

create function my_tournaments() returns setof jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('code', code, 'name', name, 'starts_on', starts_on, 'status', status, 'role', my_role(t)) from tournaments t
  where owner_id = auth.uid() or id in (select tournament_id from helpers where user_id = auth.uid()) order by id desc
$$;

create function create_tournament(p_name text) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if (select count(*) from tournaments where owner_id = auth.uid()) >= 20 then raise exception 'At most 20 tournaments. Delete an old one first'; end if;
  insert into tournaments (owner_id, name) values (auth.uid(), trim(p_name)) returning code into c;
  return c;
end $$;

create function save_tournament(p_code text, p jsonb) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code); n tournaments;
begin
  n := jsonb_populate_record(t, p);
  if (n.groups, n.overs, n.wickets) is distinct from (t.groups, t.overs, t.wickets) and exists (select 1 from matches where tournament_id = t.id) then
    raise exception 'Groups, overs and wickets are locked while there are matches. Remove the matches first'; end if;
  update tournaments set name = trim(n.name), place = nullif(trim(n.place), ''), about = nullif(trim(n.about), ''), starts_on = n.starts_on, ends_on = n.ends_on,
    status = n.status, groups = n.groups, overs = n.overs, wickets = n.wickets, pts_win = n.pts_win, pts_tie = n.pts_tie where id = t.id;
  if n.groups <> t.groups then                         -- share the teams between the new groups
    update sides d set grp = chr(65 + (x.i % greatest(n.groups, 1))::int)
      from (select id, row_number() over (order by id) - 1 i from sides where tournament_id = t.id) x where x.id = d.id;
  end if;
end $$;

create function delete_tournament(p_code text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code, '{owner}');
begin delete from tournaments where id = t.id; end $$;

-- Add a team (p_side null) or correct one. A new team without a group goes to the smallest group.
create function save_side(p_code text, p_side bigint, p_name text, p_captain text, p_grp text default null) returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code); g text := p_grp; r bigint;
begin
  if g is null then
    if p_side is null then
      select chr(64 + i) into g from generate_series(1, greatest(t.groups, 1)) i order by (select count(*) from sides where tournament_id = t.id and grp = chr(64 + i)), i limit 1;
    else select grp into g from sides where id = p_side and tournament_id = t.id; end if;
  end if;
  if ascii(g) - 64 > greatest(t.groups, 1) then raise exception 'This tournament does not have that group'; end if;
  if p_side is null then
    if (select count(*) from sides where tournament_id = t.id) >= 32 then raise exception 'At most 32 teams'; end if;
    insert into sides (tournament_id, name, captain, grp) values (t.id, trim(p_name), nullif(trim(p_captain), ''), g) returning id into r;
  else
    if exists (select 1 from sides where id = p_side and tournament_id = t.id and grp <> g) and exists (select 1 from matches where stage = 'group' and p_side in (side1, side2)) then
      raise exception 'This team already has group matches. Remove them before you change its group'; end if;
    update sides set name = trim(p_name), captain = nullif(trim(p_captain), ''), grp = g where id = p_side and tournament_id = t.id returning id into r;
    if r is null then raise exception 'No such team'; end if;
  end if;
  return r;
end $$;

create function remove_side(p_code text, p_side bigint) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code);
begin
  if exists (select 1 from matches where p_side in (side1, side2)) then raise exception 'This team has matches. Remove them first'; end if;
  delete from sides where id = p_side and tournament_id = t.id;
end $$;

-- Teams, captains, squads and pictures of the organiser's own finished auction.
create function import_auction(p_code text, p_auction text) returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code); a auctions; x teams; s bigint; n int := 0;
begin
  select * into a from auctions where code = p_auction and owner_id = auth.uid();
  if not found then raise exception 'This auction is not yours'; end if;
  if a.status <> 'finished' then raise exception 'Finish this auction first'; end if;
  for x in select * from teams where auction_id = a.id order by id loop
    s := save_side(p_code, null, x.name, x.captain);
    update sides set pic = x.pic where id = s;
    insert into members (side_id, name, role) values (s, trim(x.captain), 'Captain');
    insert into members (side_id, name, role, pic) select s, name, role, pic from players where team_id = x.id order by grp, name on conflict do nothing;
    n := n + 1;
  end loop;
  update tournaments set auction = a.code where id = t.id;
  return n;
end $$;

-- p_members: [{"name","role"}]. Names already in the squad are skipped.
create function add_members(p_code text, p_side bigint, p_members jsonb) returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code); n int;
begin
  if not exists (select 1 from sides where id = p_side and tournament_id = t.id) then raise exception 'No such team'; end if;
  insert into members (side_id, name, role) select p_side, trim(x.name), nullif(trim(x.role), '') from jsonb_to_recordset(p_members) as x(name text, role text) on conflict do nothing;
  get diagnostics n = row_count;
  if (select count(*) from members where side_id = p_side) > 25 then raise exception 'At most 25 players in a team'; end if;
  return n;
end $$;

create function remove_member(p_code text, p_member bigint) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code);
begin
  if exists (select 1 from lineups l join matches m on m.id = l.match_id where l.member_id = p_member and m.status <> 'scheduled') then raise exception 'This player has already played a match, so the name must stay'; end if;
  delete from members m using sides d where m.id = p_member and d.id = m.side_id and d.tournament_id = t.id;
end $$;

create function set_tournament_picture(p_code text, p_kind text, p_id bigint, p_pic text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code);
begin
  if p_kind = 'tournament' then update tournaments set pic = p_pic where id = t.id;
  elsif p_kind = 'side' then update sides set pic = p_pic where id = p_id and tournament_id = t.id;
  else update members m set pic = p_pic from sides d where m.id = p_id and d.id = m.side_id and d.tournament_id = t.id; end if;
  if not found then raise exception 'No such team or player'; end if;
end $$;

-- p_matches: [{"stage","side1","side2","at","venue"}]. p_replace: throw away the group matches first, if none has started.
create function add_matches(p_code text, p_matches jsonb, p_replace boolean default false) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code);
begin
  if p_replace then
    if exists (select 1 from matches where tournament_id = t.id and (status <> 'scheduled' or stage <> 'group')) then raise exception 'Matches have already started, so the fixtures cannot be made again'; end if;
    delete from matches where tournament_id = t.id;
  end if;
  if exists (select 1 from jsonb_to_recordset(p_matches) as x(side1 bigint, side2 bigint) cross join lateral (values (x.side1), (x.side2)) v(s)
             where not exists (select 1 from sides where id = v.s and tournament_id = t.id)) then raise exception 'No such team'; end if;
  insert into matches (tournament_id, stage, side1, side2, at, venue)
    select t.id, coalesce(x.stage, 'group'), x.side1, x.side2, x.at, nullif(trim(x.venue), '') from jsonb_to_recordset(p_matches) as x(stage text, side1 bigint, side2 bigint, at timestamptz, venue text);
  if (select count(*) from matches where tournament_id = t.id) > 500 then raise exception 'At most 500 matches'; end if;
end $$;

create function remove_match(p_code text, p_match bigint) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code);
begin
  delete from matches where id = p_match and tournament_id = t.id and status = 'scheduled';
  if not found then raise exception 'Only a match that has not started can be removed'; end if;
end $$;

-- Change time, venue, score or result. The winner comes from the runs; only a level knockout match needs one chosen.
create function save_match(p_code text, p_match bigint, p jsonb) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code, '{owner,admin,scorer}'); r text := my_role(t); m matches; n matches;
begin
  select * into m from matches where id = p_match and tournament_id = t.id;
  if not found then raise exception 'No such match'; end if;
  n := jsonb_populate_record(m, p);
  if r = 'scorer' then n.at := m.at; n.venue := m.venue; n.umpires := m.umpires; end if;      -- a scorer changes the score, not the plan
  if n.status in ('scheduled','no_result') then n.r1 := null; n.w1 := null; n.b1 := null; n.r2 := null; n.w2 := null; n.b2 := null; end if;
  if greatest(n.w1, n.w2) > t.wickets then raise exception 'A team can lose at most % wickets', t.wickets; end if;
  if greatest(n.b1, n.b2) > t.overs * 6 then raise exception 'A team can bat at most % overs', t.overs; end if;
  if n.bat_first not in (m.side1, m.side2) or n.toss_winner not in (m.side1, m.side2) then raise exception 'No such team'; end if;
  if n.status = 'done' then
    if n.r1 is null or n.w1 is null or coalesce(n.b1, 0) = 0 or n.r2 is null or n.w2 is null or coalesce(n.b2, 0) = 0 then raise exception 'Enter runs, wickets and overs for both teams'; end if;
    n.bat_first := coalesce(n.bat_first, m.side1);
    if n.r1 <> n.r2 then n.winner := case when n.r1 > n.r2 then m.side1 else m.side2 end;
    elsif m.stage = 'group' then n.winner := null;
    elsif n.winner is null or n.winner not in (m.side1, m.side2) then raise exception 'The scores are level. Choose who won the deciding over'; end if;
  elsif n.status = 'no_result' and m.stage <> 'group' then
    if n.winner is null or n.winner not in (m.side1, m.side2) then raise exception 'Choose which team goes to the next round'; end if;
  else n.winner := null; end if;
  -- the next round was made from this result
  if (n.status, n.winner, n.r1, n.w1, n.b1, n.r2, n.w2, n.b2) is distinct from (m.status, m.winner, m.r1, m.w1, m.b1, m.r2, m.w2, m.b2)
     and exists (select 1 from matches where tournament_id = t.id and stage_no(stage) > stage_no(m.stage)) then
    raise exception 'The next round is already made from this result. Remove those matches first'; end if;
  update matches set at = n.at, venue = nullif(trim(n.venue), ''), status = n.status, toss_winner = n.toss_winner, bat_first = n.bat_first, umpires = nullif(trim(n.umpires), ''), r1 = n.r1, w1 = n.w1, b1 = n.b1,
    r2 = n.r2, w2 = n.w2, b2 = n.b2, winner = n.winner, best = nullif(trim(n.best), ''), note = nullif(trim(n.note), '') where id = m.id;
  -- people may already have planned with the old time or ground
  if t.status <> 'draft' and n.status = 'scheduled' and m.at is not null and (n.at, nullif(trim(n.venue), '')) is distinct from (m.at, m.venue) then
    insert into news (tournament_id, body) values (t.id, 'Match changed: ' || (select name from sides where id = m.side1) || ' v ' || (select name from sides where id = m.side2) || ' is now '
      || coalesce('on ' || to_char(n.at at time zone 'Asia/Kolkata', 'FMDay FMDD FMMonth, FMHH12:MI am'), 'without a fixed time') || coalesce(', ' || nullif(trim(n.venue), ''), ''));
  end if;
  if (m.status in ('done','no_result') or n.status in ('done','no_result'))
     and (n.status, n.winner, n.r1, n.w1, n.b1, n.r2, n.w2, n.b2) is distinct from (m.status, m.winner, m.r1, m.w1, m.b1, m.r2, m.w2, m.b2) then
    insert into changes (match_id, by_role, by_user, now) values (m.id, r, auth.uid(), jsonb_build_object('status', n.status, 'winner', n.winner, 'r1', n.r1, 'w1', n.w1, 'b1', n.b1, 'r2', n.r2, 'w2', n.w2, 'b2', n.b2));
  end if;
end $$;

-- The players of both teams for this match: at most 11 from each squad.
create function set_lineup(p_code text, p_match bigint, p_members bigint[]) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code, '{owner,admin,scorer}'); m matches;
begin
  select * into m from matches where id = p_match and tournament_id = t.id;
  if not found then raise exception 'No such match'; end if;
  if exists (select 1 from unnest(p_members) x where not exists (select 1 from members where id = x and side_id in (m.side1, m.side2))) then raise exception 'A player is not in these two teams'; end if;
  delete from lineups where match_id = m.id;
  insert into lineups select distinct m.id, x from unnest(p_members) x;
  if exists (select 1 from lineups l join members b on b.id = l.member_id where l.match_id = m.id group by b.side_id having count(*) > 11) then raise exception 'At most 11 players from each team'; end if;
end $$;

create function add_news(p_code text, p_side bigint, p_body text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code);
begin
  if p_side is not null and not exists (select 1 from sides where id = p_side and tournament_id = t.id) then raise exception 'No such team'; end if;
  if (select count(*) from news where tournament_id = t.id) >= 500 then raise exception 'At most 500 announcements. Remove old ones first'; end if;
  insert into news (tournament_id, side_id, body) values (t.id, p_side, trim(p_body));
end $$;

create function remove_news(p_code text, p_news bigint) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code);
begin delete from news where id = p_news and tournament_id = t.id; end $$;

-- ───────────── co-organisers and scorers ─────────────

create function add_helper(p_code text, p_name text, p_role text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code, '{owner}');
begin
  if (select count(*) from helpers where tournament_id = t.id) >= 10 then raise exception 'At most 10 helpers'; end if;
  insert into helpers (tournament_id, name, role) values (t.id, trim(p_name), p_role);
end $$;

-- The link is only shown until somebody has used it.
create function tournament_helpers(p_code text) returns setof jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code, '{owner}');
begin return query select jsonb_build_object('id', id, 'name', name, 'role', role, 'joined', user_id is not null, 'token', case when user_id is null then token end) from helpers where tournament_id = t.id order by id; end $$;

create function remove_helper(p_code text, p_helper bigint) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code, '{owner}');
begin delete from helpers where id = p_helper and tournament_id = t.id; end $$;

create function join_tournament(p_token uuid) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare h helpers; t tournaments;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select x.* into t from tournaments x join helpers y on y.tournament_id = x.id where y.token = p_token;
  if t.owner_id = auth.uid() then raise exception 'You own this tournament. Send this link to your helper'; end if;
  update helpers set user_id = auth.uid() where token = p_token and user_id is null and created_at > now() - interval '7 days' returning * into h;
  if not found and not exists (select 1 from helpers where token = p_token and user_id = auth.uid()) then raise exception 'This link was already used or is older than 7 days. Ask the organiser for a new one'; end if;
  return t.code;
end $$;

-- ───────────── who may call what (only the new things: schema.sql has already set its own) ─────────────
revoke all on tournaments, sides, members, matches, lineups, changes, helpers, news from public, anon, authenticated;
revoke execute on function own_t(text, text[]), add_news(text, bigint, text), remove_news(text, bigint), my_role(tournaments), set_lineup(text, bigint, bigint[]), add_helper(text, text, text), tournament_helpers(text), remove_helper(text, bigint), join_tournament(uuid), stage_no(text), standings(tournaments), tournament_state(text), tournament_pics(text), my_tournaments(), create_tournament(text),
  save_tournament(text, jsonb), delete_tournament(text), save_side(text, bigint, text, text, text), remove_side(text, bigint), import_auction(text, text), add_members(text, bigint, jsonb),
  remove_member(text, bigint), set_tournament_picture(text, text, bigint, text), add_matches(text, jsonb, boolean), remove_match(text, bigint), save_match(text, bigint, jsonb) from public, anon, authenticated;
grant execute on function tournament_state(text), tournament_pics(text) to anon, authenticated;
grant execute on function my_tournaments(), create_tournament(text), save_tournament(text, jsonb), delete_tournament(text), save_side(text, bigint, text, text, text), remove_side(text, bigint),
  import_auction(text, text), add_members(text, bigint, jsonb), remove_member(text, bigint), set_tournament_picture(text, text, bigint, text), add_matches(text, jsonb, boolean),
  remove_match(text, bigint), save_match(text, bigint, jsonb), set_lineup(text, bigint, bigint[]), add_news(text, bigint, text), remove_news(text, bigint), add_helper(text, text, text), tournament_helpers(text), remove_helper(text, bigint), join_tournament(uuid) to authenticated;
