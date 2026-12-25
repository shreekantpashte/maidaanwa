-- After the auction: late players, replacements, undoing an older sale, correcting names. Also: what a paid plan opens.
-- Run after payments.sql and plan-year.sql; running it again does no harm.

alter table players add column if not exists instead_of text;      -- the player this one replaced

-- ───────────── corrections: the organiser only, and every one is in the public record ─────────────

-- The caller's running or finished auction with nobody on the stage.
create or replace function own_quiet(p_code text, p_reason text) returns auctions language plpgsql security definer set search_path = public, pg_temp as $$
declare a auctions := own(p_code);
begin
  if a.status not in ('live','finished') then raise exception 'This is for a real auction that has started. Before that, change the lists directly'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Write the reason'; end if;
  perform close_lot(a);
  if exists (select 1 from lots where auction_id = a.id and status = 'open') then raise exception 'Finish the current player first'; end if;
  return a;
end $$;

create or replace function open_again(a auctions) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if a.status = 'finished' then
    update auctions set status = 'live' where id = a.id;
    insert into log (auction_id, kind, by_organiser) values (a.id, 'reopen', true);
  end if;
end $$;

-- Players who come after the start. They are auctioned with the money the teams still have; teams get bigger by as few places as needed.
create or replace function late_players(p_code text, p_players jsonb, p_reason text) returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare a auctions := own_quiet(p_code, p_reason); n int; total int; nt int;
begin
  if exists (select 1 from jsonb_to_recordset(p_players) as x(grp text) where x.grp ~ '^[A-J]$' and ascii(x.grp) - 64 > cardinality(a.bases)) then
    raise exception 'This auction has only % groups. Put the player in one of them', cardinality(a.bases); end if;
  with new as (insert into players (auction_id, name, grp, role)
      select a.id, trim(x.name), x.grp, nullif(trim(x.role), '') from jsonb_to_recordset(p_players) as x(name text, grp text, role text) returning id)
    insert into log (auction_id, kind, player_id, by_organiser, note) select a.id, 'late', id, true, left(trim(p_reason), 200) from new;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Write at least one player'; end if;
  select count(*) into total from players where auction_id = a.id;
  select count(*) into nt from teams where auction_id = a.id;
  if total > nt * 15 then raise exception 'Each team can have at most 15 players'; end if;
  update auctions set places = greatest(places, ceil(total::numeric / nt)::int) where id = a.id;
  perform open_again(a);
  return n;
end $$;

-- Undo any sale, not only the last one. The money returns and the player comes up again.
create or replace function cancel_sale(p_code text, p_player bigint, p_reason text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a auctions := own_quiet(p_code, p_reason); l bigint;
begin
  select x.id into l from lots x join players p on p.id = x.player_id where x.auction_id = a.id and p.id = p_player and p.status = 'placed' and x.status = 'sold' order by x.id desc limit 1;
  if l is null then raise exception 'Only a player who was sold can come up again'; end if;
  perform open_again(a);
  perform cancel_lot(p_code, l, p_reason);
end $$;

-- Injured or not coming: a new player takes the same team, group and price.
create or replace function replace_player(p_code text, p_player bigint, p_name text, p_role text, p_reason text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a auctions := own_quiet(p_code, p_reason); p players;
begin
  select * into p from players where id = p_player and auction_id = a.id;
  if not found then raise exception 'No such player'; end if;
  update players set name = trim(p_name), role = nullif(trim(p_role), ''), instead_of = p.name, pic = null where id = p.id;
  update auctions set pics = pics + 1 where id = a.id;
  insert into log (auction_id, kind, player_id, team_id, by_organiser, note) values (a.id, 'replace', p.id, p.team_id, true, left(p.name || ' → ' || trim(p_name) || '. ' || trim(p_reason), 200));
end $$;

-- Spelling of a team and its captain, or of a player and the role. Allowed at any time; no rule, group or price changes.
create or replace function fix_name(p_code text, p_kind text, p_id bigint, p_name text, p_extra text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a auctions := own(p_code); was text; t teams; p players;
begin
  if p_kind = 'team' then
    select * into t from teams where id = p_id and auction_id = a.id;
    was := t.name || ' (' || t.captain || ')';
    update teams set name = trim(p_name), captain = trim(p_extra) where id = t.id;
  else
    select * into p from players where id = p_id and auction_id = a.id;
    was := p.name || coalesce(' (' || p.role || ')', '');
    update players set name = trim(p_name), role = nullif(trim(p_extra), '') where id = p.id;
  end if;
  if was is null then raise exception 'No such team or player'; end if;
  if a.status <> 'setup' then
    insert into log (auction_id, kind, by_organiser, note) values (a.id, 'name', true, left(was || ' → ' || trim(p_name) || coalesce(' (' || nullif(trim(p_extra), '') || ')', ''), 200));
  end if;
end $$;

-- A finished auction that is opened again has already used its plan.
drop trigger if exists auction_plan on auctions;
create trigger auction_plan before update of status on auctions for each row when (old.status in ('setup','practice') and new.status = 'live') execute function use_plan();

-- ───────────── what a paid plan opens ─────────────

-- Did this account ever buy a plan (p_full: the full one)? Also yes for the site owner. A used or expired plan keeps its help and guide.
create or replace function has_plan(p_full boolean) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from admins where user_id = auth.uid()) or exists (select 1 from orders where owner_id = auth.uid() and status = 'approved' and (service = 'full' or not p_full)) $$;

-- Who paid for the auction only cannot make tournaments. Before any payment everyone may still prepare one as a draft.
create or replace function tournament_lock() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if must_pay(new.owner_id) and exists (select 1 from orders where owner_id = new.owner_id and status = 'approved')
     and not exists (select 1 from orders where owner_id = new.owner_id and status = 'approved' and service = 'full') then
    raise exception 'Your plan is Auction only. Tournaments open with the Full tournament plan'; end if;
  return new;
end $$;
drop trigger if exists tournament_lock on tournaments;
create trigger tournament_lock before insert on tournaments for each row execute function tournament_lock();

create table if not exists help_topics (               -- the texts are not in the public repository
  id      int primary key,
  area    text not null check (area in ('auction','tournament')),
  section text not null,
  q       text not null,
  a       text not null,
  words   text not null default ''                     -- other words people use for the same problem
);
alter table help_topics enable row level security;

create or replace function help_list() returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('paid', has_plan(false), 'full', has_plan(true), 'count', (select count(*) from help_topics),
    'contact', (select contact from pay_settings where has_plan(false)),
    'topics', coalesce((select jsonb_agg(to_jsonb(h) order by h.id) from help_topics h where has_plan(false) and (h.area = 'auction' or has_plan(true))), '[]')) $$;

-- The PDF guides: a private folder. The site owner uploads auction-guide.pdf and tournament-guide.pdf there.
insert into storage.buckets (id, name, public) values ('guides', 'guides', false) on conflict (id) do nothing;
drop policy if exists "guides for paid plans" on storage.objects;
create policy "guides for paid plans" on storage.objects for select to authenticated using (bucket_id = 'guides'
  and ((name = 'auction-guide.pdf' and public.has_plan(false)) or (name = 'tournament-guide.pdf' and public.has_plan(true))));

-- ───────────── who may call what ─────────────
revoke all on help_topics from public, anon, authenticated;
revoke execute on function own_quiet(text, text), open_again(auctions), late_players(text, jsonb, text), cancel_sale(text, bigint, text), replace_player(text, bigint, text, text, text),
  fix_name(text, text, bigint, text, text), has_plan(boolean), tournament_lock(), help_list() from public, anon, authenticated;
grant execute on function late_players(text, jsonb, text), cancel_sale(text, bigint, text), replace_player(text, bigint, text, text, text), fix_name(text, text, bigint, text, text), has_plan(boolean), help_list() to authenticated;
