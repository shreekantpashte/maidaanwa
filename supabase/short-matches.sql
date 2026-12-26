-- Rain and walkovers: fewer overs or a new target for one match, and a win without play.
-- Run after records.sql; running it again does no harm. It replaces three functions of tournaments.sql and scoring.sql.

alter table matches add column if not exists overs int constraint match_overs check (overs between 1 and 50);         -- null = as in the tournament
alter table matches add column if not exists target int constraint match_target check (target between 1 and 999);     -- runs the second team needs to win; null = one more than the first team
alter table matches add column if not exists walkover boolean not null default false;                                 -- with status no_result and a winner: points, but no runs

-- Net Run Rate = runs scored per over minus runs given per over. A team that is all out counts as having used all overs of that match.
-- With a new target the first team counts as target minus 1 in the overs of the second team. No result and walkover do not count.
create or replace function standings(t tournaments) returns setof jsonb language sql stable security definer set search_path = public, pg_temp as $$
  with q as (select m.*, coalesce(m.overs, t.overs) * 6 full_b, m.target is not null and m.bat_first = m.side1 set1, m.target is not null and m.bat_first = m.side2 set2 from matches m where tournament_id = t.id and stage = 'group' and status in ('done','no_result')),
  g as (select id, side1, side2, status, winner, case when set1 then target - 1 else r1 end r1, case when set2 then target - 1 else r2 end r2,
             case when set1 or w1 >= t.wickets then full_b else b1 end f1, case when set2 or w2 >= t.wickets then full_b else b2 end f2 from q),
  x as (select side1 s, status, winner, r1 rf, f1 bf, r2 ra, f2 ba from g union all select side2, status, winner, r2, f2, r1, f1 from g),
  y as (select d.id, d.name, d.grp, count(x.s)::int played,
          count(*) filter (where x.winner = d.id)::int won,
          count(*) filter (where x.winner <> d.id)::int lost,
          count(*) filter (where x.status = 'done' and x.winner is null)::int tied,
          count(*) filter (where x.status = 'no_result' and x.winner is null)::int none,
          coalesce(round(6.0 * sum(rf) filter (where status = 'done') / nullif(sum(bf) filter (where status = 'done'), 0)
                       - 6.0 * sum(ra) filter (where status = 'done') / nullif(sum(ba) filter (where status = 'done'), 0), 3), 0) nrr
        from sides d left join x on x.s = d.id where d.tournament_id = t.id group by d.id)
  select to_jsonb(y) || jsonb_build_object('pts', won * t.pts_win + (tied + none) * t.pts_tie) from y
  order by grp, won * t.pts_win + (tied + none) * t.pts_tie desc, nrr desc, won desc, name
$$;

-- As in tournaments.sql, with the overs, the target and the walkover of one match.
create or replace function save_match(p_code text, p_match bigint, p jsonb) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t tournaments := own_t(p_code, '{owner,admin,scorer}'); r text := my_role(t); m matches; n matches; lim int; diff int;
begin
  select * into m from matches where id = p_match and tournament_id = t.id;
  if not found then raise exception 'No such match'; end if;
  n := jsonb_populate_record(m, p);
  if r = 'scorer' then n.at := m.at; n.venue := m.venue; n.umpires := m.umpires; end if;      -- a scorer changes the score, not the plan
  if n.status in ('scheduled','no_result') then n.r1 := null; n.w1 := null; n.b1 := null; n.r2 := null; n.w2 := null; n.b2 := null; end if;
  if greatest(n.w1, n.w2) > t.wickets then raise exception 'A team can lose at most % wickets', t.wickets; end if;
  if n.overs > t.overs then raise exception 'This tournament has % overs. One match can only be shorter', t.overs; end if;
  n.overs := nullif(n.overs, t.overs);                                                         -- null = the normal length
  n.walkover := coalesce(n.walkover, false) and n.status = 'no_result';
  if n.walkover then n.overs := null; n.target := null; end if;
  if n.target is not null then n.bat_first := coalesce(n.bat_first, m.side1); end if;
  lim := coalesce(n.overs, t.overs) * 6;
  -- with a new target the first team may have batted longer than the second one is allowed to
  if n.target is null and greatest(n.b1, n.b2) > lim and greatest(n.b1, n.b2) <= t.overs * 6 and n.overs is not null then raise exception 'A team has already batted more than % overs. Enter the new target too, or more overs', n.overs; end if;
  if greatest(n.b1, n.b2) > t.overs * 6 or (n.target is not null and case when n.bat_first = m.side1 then n.b2 else n.b1 end > lim) then raise exception 'A team can bat at most % overs', case when greatest(n.b1, n.b2) > t.overs * 6 then t.overs else n.overs end; end if;
  if n.bat_first not in (m.side1, m.side2) or n.toss_winner not in (m.side1, m.side2) then raise exception 'No such team'; end if;
  if n.status = 'done' then
    if n.r1 is null or n.w1 is null or coalesce(n.b1, 0) = 0 or n.r2 is null or n.w2 is null or coalesce(n.b2, 0) = 0 then raise exception 'Enter runs, wickets and overs for both teams'; end if;
    n.bat_first := coalesce(n.bat_first, m.side1);
    diff := n.r1 - n.r2;                                                                       -- above 0: side1 won
    if n.target is not null then diff := case when n.bat_first = m.side1 then n.target - 1 - n.r2 else n.r1 - n.target + 1 end; end if;
    if diff <> 0 then n.winner := case when diff > 0 then m.side1 else m.side2 end;
    elsif m.stage = 'group' then
      -- a tie, unless a super-over winner is named; an older winner stays only while the level score stays
      if n.winner not in (m.side1, m.side2) or (not p ? 'winner' and (m.status, m.r1, m.r2, m.target, m.bat_first) is distinct from ('done', n.r1, n.r2, n.target, n.bat_first)) then n.winner := null; end if;
    elsif n.winner is null or n.winner not in (m.side1, m.side2) then raise exception 'The scores are level. Choose who won the super over'; end if;
  elsif n.walkover then
    if n.winner is null or n.winner not in (m.side1, m.side2) then raise exception 'Walkover: choose which team gets the win'; end if;
  elsif n.status = 'no_result' and m.stage <> 'group' then
    if n.winner is null or n.winner not in (m.side1, m.side2) then raise exception 'Choose which team goes to the next round'; end if;
  else n.winner := null; end if;
  -- the next round was made from this result
  if (n.status, n.winner, n.r1, n.w1, n.b1, n.r2, n.w2, n.b2, n.overs, n.target, n.walkover) is distinct from (m.status, m.winner, m.r1, m.w1, m.b1, m.r2, m.w2, m.b2, m.overs, m.target, m.walkover)
     and exists (select 1 from matches where tournament_id = t.id and stage_no(stage) > stage_no(m.stage)) then
    raise exception 'The next round is already made from this result. Remove those matches first'; end if;
  update matches set at = n.at, venue = nullif(trim(n.venue), ''), status = n.status, toss_winner = n.toss_winner, bat_first = n.bat_first, umpires = nullif(trim(n.umpires), ''), r1 = n.r1, w1 = n.w1, b1 = n.b1,
    r2 = n.r2, w2 = n.w2, b2 = n.b2, overs = n.overs, target = n.target, walkover = n.walkover, winner = n.winner, best = nullif(trim(n.best), ''), note = nullif(trim(n.note), '') where id = m.id;
  -- people may already have planned with the old time or ground
  if t.status <> 'draft' and n.status = 'scheduled' and m.at is not null and (n.at, nullif(trim(n.venue), '')) is distinct from (m.at, m.venue) then
    insert into news (tournament_id, body) values (t.id, 'Match changed: ' || (select name from sides where id = m.side1) || ' v ' || (select name from sides where id = m.side2) || ' is now '
      || coalesce('on ' || to_char(n.at at time zone 'Asia/Kolkata', 'FMDay FMDD FMMonth, FMHH12:MI am'), 'without a fixed time') || coalesce(', ' || nullif(trim(n.venue), ''), ''));
  end if;
  if (m.status in ('done','no_result') or n.status in ('done','no_result'))
     and (n.status, n.winner, n.r1, n.w1, n.b1, n.r2, n.w2, n.b2, n.overs, n.target, n.walkover) is distinct from (m.status, m.winner, m.r1, m.w1, m.b1, m.r2, m.w2, m.b2, m.overs, m.target, m.walkover) then
    insert into changes (match_id, by_role, by_user, now) values (m.id, r, auth.uid(), jsonb_build_object('status', n.status, 'winner', n.winner, 'r1', n.r1, 'w1', n.w1, 'b1', n.b1, 'r2', n.r2, 'w2', n.w2, 'b2', n.b2, 'overs', n.overs, 'target', n.target, 'walkover', n.walkover));
  end if;
end $$;

-- As in scoring.sql: an innings ends after the overs of this match, or at its target.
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
  if x.w >= t.wickets or x.b >= coalesce(m.overs, t.overs) * 6 or (n.innings = 2 and x.r >= coalesce(m.target, first.r + 1)) or exists (select 1 from balls where match_id = m.id and innings = n.innings and kind = 'end') then raise exception 'This innings is over'; end if;
  insert into balls (match_id, innings, striker, non_striker, bowler, bat, kind, extra, wicket, out_id, fielder)
    values (m.id, n.innings, n.striker, n.non_striker, n.bowler, coalesce(n.bat, 0), coalesce(n.kind, ''), coalesce(n.extra, 0), n.wicket, n.out_id, n.fielder);
  perform sync_match(m.id);
end $$;
