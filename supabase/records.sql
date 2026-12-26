-- For the organiser after the event: every ball of a tournament for the player report, and until when files can be downloaded.
-- Run after listing.sql; running it again does no harm.

-- One year after the last saved result (auction: after its last step). null = not finished yet, so it stays open.
create or replace function event_records(p_code text) returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare a auctions; t tournaments; last timestamptz; till timestamptz;
begin
  select * into a from auctions where code = p_code and owner_id = auth.uid();
  if a.id is not null then
    if a.status = 'finished' then select max(at) into last from log where auction_id = a.id; end if;
  else
    select * into t from tournaments where code = p_code;
    if coalesce(my_role(t), '') not in ('owner', 'admin') then raise exception 'This event is not yours'; end if;
    select greatest(max(c.at), (select max(b.at) from balls b join matches m on m.id = b.match_id where m.tournament_id = t.id)) into last
      from changes c join matches m on m.id = c.match_id where m.tournament_id = t.id;
  end if;
  till := last + interval '1 year';
  -- shortcut: the page closes the buttons; the same results stay readable online, so there is nothing to hide here
  return jsonb_build_object('until', till, 'open', till is null or till > now(), 'balls', case when t.id is not null then
    (select coalesce(jsonb_object_agg(x.match_id, x.list), '{}') from (select b.match_id, jsonb_agg(to_jsonb(b) - 'match_id' - 'at' order by b.id) list
      from balls b join matches m on m.id = b.match_id where m.tournament_id = t.id group by b.match_id) x) end);
end $$;

revoke execute on function event_records(text) from public, anon, authenticated;
grant execute on function event_records(text) to authenticated;
