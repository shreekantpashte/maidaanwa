-- Lucky draw instead of an auction: no money and no bids. Captains take turns and open a hidden card; the player on it joins the team.
-- Run after backup.sql; running it again does no harm.

alter table auctions add column if not exists draw boolean not null default false;
alter table auctions add column if not exists draw_team bigint;    -- the team whose turn it is
alter table players  add column if not exists card int;            -- the number on the hidden card, shuffled inside the group; never sent to a browser before it is opened

-- After the start and after every opened card: shuffle new cards, then choose whose turn it is.
-- The team with the fewest players, then with the fewest of this group, then by chance: so teams stay equal, or one player apart, in size and in every group.
create or replace function draw_next() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare a auctions; g text; stay boolean := tg_op = 'INSERT';     -- a late or missing player does not take the turn away from an equal team
begin
  if tg_table_name = 'auctions' then stay := to_jsonb(old) ->> 'status' = to_jsonb(new) ->> 'status'; end if;
  select * into a from auctions where id = case when tg_table_name = 'auctions' then (to_jsonb(new) ->> 'id')::bigint else (to_jsonb(new) ->> 'auction_id')::bigint end;
  if not a.draw or a.status not in ('practice','live') then return null; end if;
  if tg_table_name = 'auctions' or tg_op = 'INSERT' then
    update players p set card = s.n from (select id, row_number() over (partition by grp order by gen_random_uuid()) n from players where auction_id = a.id and status = 'waiting') s where p.id = s.id;
  end if;
  select min(grp) into g from players where auction_id = a.id and status = 'waiting';
  update auctions set draw_team = case when g is not null then (select t.id from teams t left join players p on p.team_id = t.id where t.auction_id = a.id
    group by t.id order by count(p.id), count(p.id) filter (where p.grp = g), (stay and t.id = a.draw_team) desc, gen_random_uuid() limit 1) end where id = a.id;
  return null;
end $$;
drop trigger if exists draw_next on auctions;
create trigger draw_next after update of status on auctions for each row when (new.draw) execute function draw_next();
drop trigger if exists draw_next on players;
create trigger draw_next after insert or update of status on players for each row execute function draw_next();

-- Open one card for the team whose turn it is. The auction row must be locked by the caller. p_card null = any card.
create or replace function open_card(a auctions, p_team bigint, p_card int, p_by_organiser boolean) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare p players;
begin
  if not a.draw then raise exception 'This event is an auction, not a lucky draw'; end if;
  if a.status not in ('practice','live') then raise exception 'The lucky draw is not running'; end if;
  if a.draw_team is null then return; end if;                     -- a practice run is complete
  if p_team <> a.draw_team then raise exception 'It is not your turn yet'; end if;
  select * into p from players where auction_id = a.id and status = 'waiting' and (p_card is null or card = p_card)
    and grp = (select min(grp) from players where auction_id = a.id and status = 'waiting') order by gen_random_uuid() limit 1;
  if not found then raise exception 'This card is already open. Choose another one'; end if;
  insert into lots (auction_id, player_id, round, base, status, team_id, price) values (a.id, p.id, 1, 0, 'drawn', p_team, 0);
  update players set status = 'placed', team_id = p_team, price = 0 where id = p.id;
  insert into log (auction_id, kind, player_id, team_id, amount, by_organiser) values (a.id, 'drawn', p.id, p_team, p.card, p_by_organiser);
  if a.status = 'live' and not exists (select 1 from players where auction_id = a.id and status = 'waiting') then
    update auctions set status = 'finished' where id = a.id;
    insert into log (auction_id, kind) values (a.id, 'finish');
  end if;
end $$;

-- The organiser opens a card for a captain whose phone has failed. Only for the team on the button: if that captain was faster, nothing happens.
create or replace function draw_for(p_code text, p_team bigint) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a auctions := own(p_code);
begin
  if a.draw and a.draw_team <> p_team then raise exception 'This captain has just opened a card. Now it is another team''s turn'; end if;
  perform open_card(a, p_team, null, true);
end $$;

-- A player on a closed card who is not coming, and nobody comes instead: the card leaves the draw.
create or replace function player_out(p_code text, p_player bigint, p_reason text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a auctions := own_quiet(p_code, p_reason); p players;
begin
  if not a.draw then raise exception 'This is only for a lucky draw'; end if;
  select * into p from players where id = p_player and auction_id = a.id and status = 'waiting';
  if not found then raise exception 'This card is already open. Use "Replace a player"'; end if;
  update log set note = left(p.name || coalesce('. Reason: ' || note, ''), 200), player_id = null where player_id = p.id;   -- the record keeps its lines
  delete from players where id = p.id;
  insert into log (auction_id, kind, by_organiser, note) values (a.id, 'out', true, left(p.name || '. Reason: ' || trim(p_reason), 200));
  update auctions set places = ceil((select count(*) from players where auction_id = a.id)::numeric / (select count(*) from teams where auction_id = a.id)), status = status where id = a.id;   -- draw_next: new cards, new turn
  if a.status = 'live' and not exists (select 1 from players where auction_id = a.id and status = 'waiting') then
    update auctions set status = 'finished' where id = a.id;
    insert into log (auction_id, kind) values (a.id, 'finish');
  end if;
end $$;

create or replace function draw_card(p_key uuid, p_card int) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a auctions; tid bigint;
begin
  if p_card is null then raise exception 'Choose a card'; end if;
  select x.* into a from auctions x join teams t on t.auction_id = x.id where t.key = p_key for update of x;
  select id into tid from teams where key = p_key;               -- again after the lock: the link may have been replaced
  if tid is null then raise exception 'This phone can no longer choose. Ask the organiser for a new link'; end if;
  perform open_card(a, tid, p_card, false);
end $$;

-- Auction or lucky draw. Captains agreed to other rules, so they accept again.
create or replace function set_draw(p_code text, p_draw boolean) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a auctions := own_setup(p_code);
begin
  if a.draw = p_draw then return; end if;
  update auctions set draw = p_draw, version = version + 1 where id = a.id;
  update teams set key = null, rules_at = null where auction_id = a.id;
end $$;

-- As in schema.sql, and for a lucky draw: the cards still closed in this group, never who is on them.
create or replace function auction_state(p_code text) returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'now', clock_timestamp(),
    'auction', to_jsonb(a) - 'id' - 'owner_id' - 'created_at',
    'lot', (select to_jsonb(l) - 'auction_id' || jsonb_build_object('next', case when l.status = 'open' then next_amount(a, l) end)
            from lots l where l.auction_id = a.id order by l.id desc limit 1),
    'teams', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'captain', t.captain, 'ready', t.rules_at is not null,
                'left', a.purse - coalesce((select sum(price) from players p where p.team_id = t.id), 0),
                'max', (select team_max(a, t.id, p.grp) from lots l join players p on p.id = l.player_id where l.auction_id = a.id and l.status = 'open')
              ) order by t.id), '[]') from teams t where t.auction_id = a.id),
    'players', (select coalesce(jsonb_agg(to_jsonb(p) - 'auction_id' - 'pic' - 'card' order by p.grp, p.name), '[]') from players p where p.auction_id = a.id))
    || case when a.draw and a.status in ('practice','live') then jsonb_build_object('cards', (select coalesce(jsonb_agg(card order by card), '[]') from players
         where auction_id = a.id and status = 'waiting' and grp = (select min(grp) from players where auction_id = a.id and status = 'waiting'))) else '{}' end
  from auctions a where a.code = p_code
$$;

-- As in schema.sql, but a lucky draw needs no money.
create or replace function start_auction(p_code text, p_practice boolean) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a auctions := own_setup(p_code); nt int; np int; pl int;
begin
  select count(*) into nt from teams where auction_id = a.id;
  select count(*) into np from players where auction_id = a.id;
  if nt < 2 then raise exception 'Add at least 2 teams'; end if;
  if np < nt * 6 then raise exception 'Each team needs at least 6 players: % for % teams, and you have %', nt * 6, nt, np; end if;
  if np > nt * 15 then raise exception 'Each team can have at most 15 players: % for % teams, and you have %. Add a team', nt * 15, nt, np; end if;
  pl := ceil(np::numeric / nt);
  if not a.draw and a.purse < a.reserve * pl then raise exception 'Give each team more money: % players each need at least ₹% Lakh', pl, a.reserve * pl / 10.0; end if;
  if not p_practice and exists (select 1 from teams where auction_id = a.id and rules_at is null) then
    raise exception 'Every captain must accept the rules first';
  end if;
  update auctions set status = case when p_practice then 'practice' else 'live' end, places = pl where id = a.id;
  insert into log (auction_id, kind, by_organiser) values (a.id, 'start', true);
end $$;

-- As in schema.sql, for auctions only.
create or replace function next_player(p_code text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a auctions := own(p_code); p players; tm bigint; r int;
begin
  if a.draw then raise exception 'Refresh this page, then try again'; end if;     -- a page from before draw_for()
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

revoke execute on function draw_next(), open_card(auctions, bigint, int, boolean), draw_card(uuid, int), draw_for(text, bigint), player_out(text, bigint, text), set_draw(text, boolean), auction_state(text), start_auction(text, boolean), next_player(text) from public, anon, authenticated;
grant execute on function draw_card(uuid, int), auction_state(text) to anon, authenticated;
grant execute on function draw_for(text, bigint), player_out(text, bigint, text), set_draw(text, boolean), start_auction(text, boolean), next_player(text) to authenticated;
