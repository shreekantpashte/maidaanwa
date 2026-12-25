-- Player auction: run ONCE in a NEW, empty Supabase project (SQL Editor → paste → Run).
-- Browsers cannot read or write any table. They can only call the functions granted at the bottom,
-- so every rule (money, limits, timer, random order) is decided here and not on anyone's phone.

-- Photos and logos: small pictures made by the organiser's browser. Only plain base64 images, so nothing else can be stored.
create domain picture as text check (length(value) <= 40000 and value ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$');

create table auctions (
  id         bigint generated always as identity primary key,
  code       text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),  -- public, in the live link
  owner_id   uuid not null references auth.users on delete cascade,
  name       text not null check (length(trim(name)) between 3 and 60),
  event_at   timestamptz,
  status     text not null default 'setup' check (status in ('setup','practice','live','finished')),
  -- all amounts are in steps of 10,000 pretend rupees: 10 = 1 lakh, 1000 = 1 crore
  purse      int not null default 1000 check (purse between 100 and 1000),
  squad      int not null default 7 check (squad between 6 and 15),  -- players per team the prices were made for
  max_bid    int not null default 400,                 -- most for one player
  reserve    int not null default 20 check (reserve > 0),  -- kept for each empty place; also the round 2 base price
  bases      int[] not null default '{100,50,20}'      -- base price of group A, B, C ... J; its length is the number of groups
             check (cardinality(bases) between 1 and 10 and array_position(bases, null) is null),
  step_low   int not null default 10 check (step_low > 0),
  step_from  int not null default 200 check (step_from >= 0),
  step_high  int not null default 20 check (step_high > 0),
  timer      int not null default 15 check (timer between 5 and 60),  -- seconds after each bid; the first bid gets double
  places     int,                                      -- players in the biggest team; fixed at start
  version    int not null default 1,                   -- goes up when the rules change; a captain can only accept the version they read
  pics       int not null default 0,                   -- goes up when a picture changes, so pages download pictures only then
  created_at timestamptz not null default now(),
  constraint base_prices check (reserve <= all (bases)),
  constraint max_bid_range check (max_bid >= all (bases) and max_bid <= purse)
);

create table teams (
  id         bigint generated always as identity primary key,
  auction_id bigint not null references auctions on delete cascade,
  name       text not null check (length(trim(name)) between 2 and 40),
  captain    text not null check (length(trim(captain)) between 2 and 60),
  token      uuid not null unique default gen_random_uuid(),  -- in the captain's link; the organiser can see it
  key        uuid unique,                                     -- given once to the phone that accepts the rules; nobody else sees it
  rules_at   timestamptz,
  pic        picture                                          -- logo
);
create unique index teams_name on teams (auction_id, lower(trim(name)));

create table players (
  id         bigint generated always as identity primary key,
  auction_id bigint not null references auctions on delete cascade,
  name       text not null check (length(trim(name)) between 2 and 60),
  grp        text not null check (grp ~ '^[A-J]$'),
  role       text check (length(role) <= 40),
  status     text not null default 'waiting' check (status in ('waiting','unsold','left','placed')),
  team_id    bigint references teams,
  price      int,                                      -- 0 = placed by the final draw
  pic        picture                                   -- photo
);
create unique index players_name on players (auction_id, lower(trim(name)));

create table lots (                                    -- one player on the stage
  id          bigint generated always as identity primary key,
  auction_id  bigint not null references auctions on delete cascade,
  player_id   bigint not null references players on delete cascade,
  round       int not null,                            -- 1 = normal, 2 = unsold players again, 3 = final draw
  base        int not null,
  status      text not null default 'open' check (status in ('open','sold','unsold','cancelled','drawn')),
  team_id     bigint references teams,                 -- highest bidder
  price       int,
  ends_at     timestamptz,
  paused_left numeric                                  -- seconds left while paused
);
create unique index one_open_lot on lots (auction_id) where status = 'open';

create table log (                                     -- the public record: no function edits a row of a real auction
  id           bigint generated always as identity primary key,
  auction_id   bigint not null references auctions on delete cascade,
  at           timestamptz not null default clock_timestamp(),
  kind         text not null,
  player_id    bigint references players on delete cascade,
  team_id      bigint references teams on delete cascade,
  amount       int,
  by_organiser boolean not null default false,
  note         text check (length(note) <= 200)
);
create index log_auction on log (auction_id, id);
create index players_auction on players (auction_id);
create index lots_auction on lots (auction_id, id);

alter table auctions enable row level security;
alter table teams    enable row level security;
alter table players  enable row level security;
alter table lots     enable row level security;
alter table log      enable row level security;       -- no policies on purpose

-- Tell every open page "something changed"; the page then asks auction_state(). Carries no data.
create function ping() returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    perform realtime.send('{}'::jsonb, 'changed', 'auction-' || (select code from auctions where id = new.auction_id), false);
  exception when others then null;                     -- a live-update problem must never lose a bid; pages also poll
  end;
  return null;
end $$;
create trigger log_ping after insert on log for each row execute function ping();

-- ───────────── internal helpers (not callable from the browser) ─────────────

-- The caller's auction, locked: all changes to one auction happen strictly one after another.
create function own(p_code text) returns auctions language plpgsql security definer set search_path = public as $$
declare a auctions;
begin
  select * into a from auctions where code = p_code and owner_id = auth.uid() for update;
  if not found then raise exception 'This auction is not yours'; end if;
  return a;
end $$;

create function own_setup(p_code text) returns auctions language plpgsql security definer set search_path = public as $$
declare a auctions := own(p_code);
begin
  if a.status <> 'setup' then raise exception 'Teams, players and rules are locked once the auction starts'; end if;
  return a;
end $$;

create function base_price(a auctions, g text) returns int language sql immutable as
$$ select a.bases[ascii(g) - 64] $$;

-- The only amount that can be bid next; null = the limit for one player is reached.
create function next_amount(a auctions, l lots) returns int language sql immutable as $$
  select case when l.price is null then l.base
              when l.price >= a.max_bid then null
              else least(l.price + case when l.price < a.step_from then a.step_low else a.step_high end, a.max_bid) end
$$;

-- Teams end up equal, or one player apart: only as many teams as needed may take the last place.
create function has_room(a auctions, p_team bigint) returns boolean language sql stable security definer set search_path = public as $$
  with n as (select t.id, count(p.id) c from teams t left join players p on p.team_id = t.id where t.auction_id = a.id group by t.id)
  select c < a.places - 1 or (c = a.places - 1 and (select count(*) from n where c >= a.places)
    < (select count(*) from players where auction_id = a.id) - (a.places - 1) * (select count(*) from n))
  from n where id = p_team
$$;

-- The most a team may bid for a player of this group: never above the limit for one player, and always
-- leaving `reserve` for every other place it still has to fill. Every group is shared equally (rounded up).
-- 0 = it cannot bid at all.
create function team_max(a auctions, p_team bigint, g text) returns int language sql stable security definer set search_path = public as $$
  select case when not has_room(a, p_team) then 0
              when count(*) filter (where grp = g) >= (select ceil(count(*)::numeric / (select count(*) from teams where auction_id = a.id)) from players where auction_id = a.id and grp = g) then 0
              else greatest(0, least(a.max_bid, a.purse - coalesce(sum(price), 0)::int - a.reserve * (a.places - count(*)::int - 1))) end
  from players where team_id = p_team
$$;

-- Close the open lot if its time is over. The auction row must be locked by the caller.
create function close_lot(a auctions) returns void language plpgsql security definer set search_path = public as $$
declare l lots;
begin
  select * into l from lots where auction_id = a.id and status = 'open';
  if not found or l.paused_left is not null or clock_timestamp() < l.ends_at then return; end if;
  if l.team_id is null then
    update lots set status = 'unsold' where id = l.id;
    update players set status = case l.round when 1 then 'unsold' else 'left' end where id = l.player_id;
    insert into log (auction_id, kind, player_id) values (a.id, 'unsold', l.player_id);
  else
    update lots set status = 'sold' where id = l.id;
    update players set status = 'placed', team_id = l.team_id, price = l.price where id = l.player_id;
    insert into log (auction_id, kind, player_id, team_id, amount) values (a.id, 'sold', l.player_id, l.team_id, l.price);
  end if;
end $$;

create function do_bid(a auctions, p_team bigint, p_lot bigint, p_amount int, p_by_organiser boolean) returns void
language plpgsql security definer set search_path = public as $$
declare l lots; g text;
begin
  if a.status not in ('practice','live') then raise exception 'The auction is not running'; end if;
  perform close_lot(a);
  select * into l from lots where auction_id = a.id and status = 'open';
  -- returns instead of raising: an error here would undo the sale that close_lot() has just recorded
  if not found or l.id <> p_lot then return; end if;
  if l.paused_left is not null then raise exception 'The auction is paused'; end if;
  if l.team_id = p_team then raise exception 'You already have the highest bid'; end if;
  if p_amount is distinct from next_amount(a, l) then raise exception 'Another team bid first'; end if;
  select grp into g from players where id = l.player_id;
  if p_amount > team_max(a, p_team, g) then raise exception 'This bid is above your maximum'; end if;
  update lots set team_id = p_team, price = p_amount, ends_at = clock_timestamp() + make_interval(secs => a.timer) where id = l.id;
  insert into log (auction_id, kind, player_id, team_id, amount, by_organiser) values (a.id, 'bid', l.player_id, p_team, p_amount, p_by_organiser);
end $$;

-- ───────────── public: watching ─────────────

create function auction_state(p_code text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'now', clock_timestamp(),
    'auction', to_jsonb(a) - 'id' - 'owner_id' - 'created_at',
    'lot', (select to_jsonb(l) - 'auction_id' || jsonb_build_object('next', case when l.status = 'open' then next_amount(a, l) end)
            from lots l where l.auction_id = a.id order by l.id desc limit 1),
    'teams', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'captain', t.captain, 'ready', t.rules_at is not null,
                'left', a.purse - coalesce((select sum(price) from players p where p.team_id = t.id), 0),
                'max', (select team_max(a, t.id, p.grp) from lots l join players p on p.id = l.player_id where l.auction_id = a.id and l.status = 'open')
              ) order by t.id), '[]') from teams t where t.auction_id = a.id),
    'players', (select coalesce(jsonb_agg(to_jsonb(p) - 'auction_id' - 'pic' order by p.grp, p.name), '[]') from players p where p.auction_id = a.id))
  from auctions a where a.code = p_code
$$;

-- shortcut: all pictures of an auction in one answer (about 15 KB each), move to Supabase Storage if auctions pass 100 photos.
create function auction_pics(p_code text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'teams', (select coalesce(jsonb_object_agg(id, pic), '{}') from teams where auction_id = a.id and pic is not null),
    'players', (select coalesce(jsonb_object_agg(id, pic), '{}') from players where auction_id = a.id and pic is not null))
  from auctions a where a.code = p_code
$$;

-- Everything after p_after, oldest first, so a page only downloads what is new.
create function auction_log(p_code text, p_after bigint default 0) returns setof jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(g) - 'auction_id' from log g join auctions a on a.id = g.auction_id
  where a.code = p_code and g.id > p_after order by g.id limit 1000
$$;

-- Any page may ask for this when the clock reaches zero. It does nothing before that.
create function settle(p_code text) returns void language plpgsql security definer set search_path = public as $$
declare a auctions;
begin
  if not exists (select 1 from auctions x join lots l on l.auction_id = x.id
                 where x.code = p_code and l.status = 'open' and l.paused_left is null and l.ends_at <= clock_timestamp()) then return; end if;
  select * into a from auctions where code = p_code for update;
  perform close_lot(a);
end $$;

-- ───────────── captains (private link, no account) ─────────────

create function team_invite(p_token uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('code', a.code, 'team_id', t.id, 'used', t.key is not null)
  from teams t join auctions a on a.id = t.auction_id where t.token = p_token
$$;

-- First phone to accept gets the bidding key, and the link stops working for everyone else.
create function accept_rules(p_token uuid, p_version int) returns uuid language plpgsql security definer set search_path = public as $$
declare a auctions; t teams;
begin
  -- locked, so the rules cannot change between this check and the acceptance
  select x.* into a from auctions x join teams y on y.auction_id = x.id where y.token = p_token for update of x;
  if a.version <> p_version or p_version is null then raise exception 'The rules have changed. Read the new rules, then accept them'; end if;
  update teams set key = gen_random_uuid(), rules_at = now() where token = p_token and key is null returning * into t;
  if not found then raise exception 'This link was already used on another phone. Ask the organiser for a new link'; end if;
  insert into log (auction_id, kind, team_id) values (t.auction_id, 'rules', t.id);
  return t.key;
end $$;

create function key_works(p_key uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from teams where key = p_key) $$;

create function place_bid(p_key uuid, p_lot bigint, p_amount int) returns void language plpgsql security definer set search_path = public as $$
declare a auctions; tid bigint;
begin
  select x.* into a from auctions x join teams t on t.auction_id = x.id where t.key = p_key for update of x;
  -- read again after the lock: the organiser may have replaced the link while we waited
  select id into tid from teams where key = p_key;
  if tid is null then raise exception 'This phone can no longer bid. Ask the organiser for a new link'; end if;
  perform do_bid(a, tid, p_lot, p_amount, false);
end $$;

-- ───────────── organiser (signed in) ─────────────

create function my_auctions() returns setof jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('code', code, 'name', name, 'event_at', event_at, 'status', status)
  from auctions where owner_id = auth.uid() order by id desc
$$;

create function create_auction(p_name text) returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if (select count(*) from auctions where owner_id = auth.uid()) >= 50 then raise exception 'At most 50 auctions for one account'; end if;
  insert into auctions (owner_id, name) values (auth.uid(), trim(p_name)) returning code into c;
  return c;
end $$;

create function save_rules(p_code text, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare a auctions := own_setup(p_code); n auctions;
begin
  n := jsonb_populate_record(a, p);
  if exists (select 1 from players where auction_id = a.id and ascii(grp) - 64 > cardinality(n.bases)) then
    raise exception 'Some players are in a group you are removing. Move or remove them first'; end if;
  update auctions set name = trim(n.name), event_at = n.event_at, purse = n.purse, squad = n.squad, max_bid = n.max_bid, reserve = n.reserve,
    bases = n.bases, step_low = n.step_low, step_from = n.step_from, step_high = n.step_high, timer = n.timer
    where id = a.id;
  -- captains agreed to the old numbers, so they must accept again
  if (n.purse, n.max_bid, n.reserve, n.bases, n.step_low, n.step_from, n.step_high, n.timer)
     is distinct from (a.purse, a.max_bid, a.reserve, a.bases, a.step_low, a.step_from, a.step_high, a.timer) then
    update auctions set version = version + 1 where id = a.id;
    update teams set key = null, rules_at = null where auction_id = a.id;
  end if;
end $$;

create function add_team(p_code text, p_name text, p_captain text) returns void language plpgsql security definer set search_path = public as $$
declare a auctions := own_setup(p_code);
begin
  if (select count(*) from teams where auction_id = a.id) >= 30 then raise exception 'At most 30 teams'; end if;
  insert into teams (auction_id, name, captain) values (a.id, trim(p_name), trim(p_captain));
end $$;

create function remove_team(p_code text, p_team bigint) returns void language plpgsql security definer set search_path = public as $$
declare a auctions := own_setup(p_code);
begin delete from teams where id = p_team and auction_id = a.id; end $$;

-- p_players: [{"name","grp","role"}]. Names already in the list are skipped, so uploading twice is safe.
create function add_players(p_code text, p_players jsonb) returns int language plpgsql security definer set search_path = public as $$
declare a auctions := own_setup(p_code); n int;
begin
  if exists (select 1 from jsonb_to_recordset(p_players) as x(grp text) where x.grp ~ '^[A-J]$' and ascii(x.grp) - 64 > cardinality(a.bases)) then
    raise exception 'This auction has only % groups. Add more groups in the rules first', cardinality(a.bases); end if;
  insert into players (auction_id, name, grp, role)
    select a.id, trim(x.name), x.grp, nullif(trim(x.role), '') from jsonb_to_recordset(p_players) as x(name text, grp text, role text)
    on conflict do nothing;
  get diagnostics n = row_count;
  if (select count(*) from players where auction_id = a.id) > 500 then raise exception 'At most 500 players'; end if;
  return n;
end $$;

create function remove_player(p_code text, p_player bigint) returns void language plpgsql security definer set search_path = public as $$
declare a auctions := own_setup(p_code);
begin delete from players where id = p_player and auction_id = a.id; end $$;

-- One team logo or one player photo. Allowed at any time: a picture changes no rule.
create function set_picture(p_code text, p_kind text, p_id bigint, p_pic text) returns void language plpgsql security definer set search_path = public as $$
declare a auctions := own(p_code);
begin
  if p_kind = 'team' then update teams set pic = p_pic where id = p_id and auction_id = a.id;
  else update players set pic = p_pic where id = p_id and auction_id = a.id; end if;
  if not found then raise exception 'No such team or player'; end if;
  update auctions set pics = pics + 1 where id = a.id;
end $$;

create function team_links(p_code text) returns jsonb language plpgsql security definer set search_path = public as $$
declare a auctions := own(p_code);
begin return (select coalesce(jsonb_object_agg(id, token), '{}') from teams where auction_id = a.id); end $$;

create function new_link(p_code text, p_team bigint) returns void language plpgsql security definer set search_path = public as $$
declare a auctions := own(p_code);
begin
  update teams set token = gen_random_uuid(), key = null, rules_at = null where id = p_team and auction_id = a.id;
  if not found then raise exception 'No such team'; end if;
  insert into log (auction_id, kind, team_id, by_organiser) values (a.id, 'link', p_team, true);
end $$;

create function start_auction(p_code text, p_practice boolean) returns void language plpgsql security definer set search_path = public as $$
declare a auctions := own_setup(p_code); nt int; np int; pl int;
begin
  select count(*) into nt from teams where auction_id = a.id;
  select count(*) into np from players where auction_id = a.id;
  if nt < 2 then raise exception 'Add at least 2 teams'; end if;
  if np < nt * 6 then raise exception 'Each team needs at least 6 players: % for % teams, and you have %', nt * 6, nt, np; end if;
  if np > nt * 15 then raise exception 'Each team can have at most 15 players: % for % teams, and you have %. Add a team', nt * 15, nt, np; end if;
  pl := ceil(np::numeric / nt);
  if a.purse < a.reserve * pl then raise exception 'Give each team more money: % players each need at least ₹% Lakh', pl, a.reserve * pl / 10.0; end if;
  if not p_practice and exists (select 1 from teams where auction_id = a.id and rules_at is null) then
    raise exception 'Every captain must accept the rules first';
  end if;
  update auctions set status = case when p_practice then 'practice' else 'live' end, places = pl where id = a.id;
  insert into log (auction_id, kind, by_organiser) values (a.id, 'start', true);
end $$;

-- Practice only. A real auction can never be wiped or run again.
create function end_practice(p_code text) returns void language plpgsql security definer set search_path = public as $$
declare a auctions := own(p_code);
begin
  if a.status <> 'practice' then raise exception 'Only a practice auction can be cleared'; end if;
  delete from log where auction_id = a.id and kind not in ('rules', 'link');
  delete from lots where auction_id = a.id;
  update players set status = 'waiting', team_id = null, price = null where auction_id = a.id;
  update auctions set status = 'setup', places = null where id = a.id;
end $$;

-- Bring the next player: Group A, then B and so on, random inside a group; then unsold players once more at the lowest price;
-- then anyone still left is placed by a random draw; then the auction is finished.
create function next_player(p_code text) returns void language plpgsql security definer set search_path = public as $$
declare a auctions := own(p_code); p players; tm bigint; r int;
begin
  if a.status not in ('practice','live') then raise exception 'The auction is not running'; end if;
  perform close_lot(a);
  if exists (select 1 from lots where auction_id = a.id and status = 'open') then raise exception 'Finish the current player first'; end if;
  select * into p from players where auction_id = a.id and status <> 'placed'
    order by array_position(array['waiting','unsold','left'], status), grp, gen_random_uuid() limit 1;
  if not found then
    -- a practice run stays open until the organiser clears it
    if a.status = 'live' then
      update auctions set status = 'finished' where id = a.id;
      insert into log (auction_id, kind, by_organiser) values (a.id, 'finish', true);
    end if;
    return;
  end if;
  if p.status = 'left' then
    select t.id into tm from teams t left join players q on q.team_id = t.id where t.auction_id = a.id and has_room(a, t.id)
      group by t.id
      order by count(q.id) filter (where q.grp = p.grp), count(q.id), gen_random_uuid() limit 1;
    insert into lots (auction_id, player_id, round, base, status, team_id, price) values (a.id, p.id, 3, 0, 'drawn', tm, 0);
    update players set status = 'placed', team_id = tm, price = 0 where id = p.id;
    insert into log (auction_id, kind, player_id, team_id) values (a.id, 'drawn', p.id, tm);
    return;
  end if;
  r := case p.status when 'waiting' then 1 else 2 end;
  insert into lots (auction_id, player_id, round, base, ends_at)
    values (a.id, p.id, r, case r when 1 then base_price(a, p.grp) else a.reserve end, clock_timestamp() + make_interval(secs => a.timer * 2));
  insert into log (auction_id, kind, player_id, amount) values (a.id, 'player', p.id, case r when 1 then base_price(a, p.grp) else a.reserve end);
end $$;

create function pause_auction(p_code text, p_pause boolean) returns void language plpgsql security definer set search_path = public as $$
declare a auctions := own(p_code);
begin
  perform close_lot(a);
  if p_pause then
    update lots set paused_left = extract(epoch from ends_at - clock_timestamp()) where auction_id = a.id and status = 'open' and paused_left is null;
  else -- at least 5 seconds after a break, so nobody is caught out
    update lots set ends_at = clock_timestamp() + make_interval(secs => greatest(paused_left, 5)::float8), paused_left = null
      where auction_id = a.id and status = 'open' and paused_left is not null;
  end if;
  if found then insert into log (auction_id, kind, by_organiser) values (a.id, case when p_pause then 'pause' else 'resume' end, true); end if;
end $$;

-- Undo a sale or stop the current bidding. The player comes up again, and the record shows it with the reason.
create function cancel_lot(p_code text, p_lot bigint, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare a auctions := own(p_code); l lots;
begin
  if a.status not in ('practice','live') then raise exception 'The auction is not running'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Write the reason'; end if;
  perform close_lot(a);
  update lots set status = 'cancelled', paused_left = null where id = p_lot and auction_id = a.id and status in ('open','sold') returning * into l;
  if not found then raise exception 'Only a sale or the current bidding can be cancelled'; end if;
  update players set status = case l.round when 1 then 'waiting' else 'unsold' end, team_id = null, price = null where id = l.player_id;
  insert into log (auction_id, kind, player_id, team_id, amount, by_organiser, note) values (a.id, 'cancel', l.player_id, l.team_id, l.price, true, trim(p_reason));
end $$;

create function organiser_bid(p_code text, p_team bigint, p_lot bigint, p_amount int) returns void language plpgsql security definer set search_path = public as $$
declare a auctions := own(p_code);
begin
  if not exists (select 1 from teams where id = p_team and auction_id = a.id) then raise exception 'No such team'; end if;
  perform do_bid(a, p_team, p_lot, p_amount, true);
end $$;

-- ───────────── who may call what (Supabase grants everything by default, so take it back first) ─────────────
revoke all on all tables in schema public from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function auction_state(text), auction_pics(text), auction_log(text, bigint), settle(text), team_invite(uuid), accept_rules(uuid, int),
  key_works(uuid), place_bid(uuid, bigint, int) to anon, authenticated;
grant execute on function my_auctions(), create_auction(text), save_rules(text, jsonb), add_team(text, text, text), remove_team(text, bigint),
  add_players(text, jsonb), remove_player(text, bigint), set_picture(text, text, bigint, text), team_links(text), new_link(text, bigint), start_auction(text, boolean),
  end_practice(text), next_player(text), pause_auction(text, boolean), cancel_lot(text, bigint, text), organiser_bid(text, bigint, bigint, int) to authenticated;
