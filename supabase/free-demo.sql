-- What works without a plan: a practice auction with 6 sold players, and one private tournament with 2 overs in each innings.
-- The limits are for each event, so a second account gives nothing extra. Run after scoring.sql; running it again does no harm.

-- An approved plan that is still waiting to be used.
create or replace function plan_waits(p_owner uuid, p_services text[]) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from orders where owner_id = p_owner and status = 'approved' and decided_at > now() - interval '1 year' and service = any (p_services)
    and case when service = 'score' or p_services = '{full}' then tournament is null else auction is null end) $$;

create or replace function demo_auction() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare a auctions;
begin
  select * into a from auctions where id = new.auction_id;
  if a.status = 'practice' and must_pay(a.owner_id) and not exists (select 1 from orders where auction = a.code) and not plan_waits(a.owner_id, '{auction,full}')
     and (select count(*) from players where auction_id = a.id and status = 'placed') >= 6 then
    raise exception 'The free demo ends after 6 sold players. With a plan you can practise the whole auction. Open Plans and payments in your account'; end if;
  return new;
end $$;
drop trigger if exists demo_auction on lots;
create trigger demo_auction before insert on lots for each row execute function demo_auction();

create or replace function demo_cup(t tournaments) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select t.status = 'draft' and must_pay(t.owner_id) and not exists (select 1 from orders where tournament = t.code) and not plan_waits(t.owner_id, case when t.only_score then '{score}' else '{full}' end::text[]) $$;

create or replace function demo_limits() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_table_name = 'tournaments' then
    if demo_cup(new) and exists (select 1 from tournaments t where t.owner_id = new.owner_id and demo_cup(t)) then
      raise exception 'The free demo has one private tournament. Choose a plan, or delete the old one first'; end if;
  elsif tg_table_name = 'helpers' then
    if (select demo_cup(t) from tournaments t where t.id = new.tournament_id) then raise exception 'Helpers need a plan. The free demo is only for you'; end if;
  elsif new.kind not in ('retire', 'end') and (select demo_cup(t) from tournaments t join matches m on m.tournament_id = t.id where m.id = new.match_id)
        and (select b from innings_total(new.match_id, new.innings)) >= 12 then
    raise exception 'The free demo ends after 2 overs in each innings. To try the second innings, press End this innings now under More'; end if;
  return new;
end $$;
drop trigger if exists zz_demo on tournaments;       -- zz: after the locks of a paid plan
create trigger zz_demo before insert on tournaments for each row execute function demo_limits();
drop trigger if exists zz_demo on helpers;
create trigger zz_demo before insert on helpers for each row execute function demo_limits();
drop trigger if exists zz_demo on balls;
create trigger zz_demo before insert on balls for each row execute function demo_limits();

-- For the revenue report: every payment, not only the last 200.
create or replace function admin_orders() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform only_admin();
  return coalesce((select jsonb_agg(x) from (select to_jsonb(o) - 'owner_id' || jsonb_build_object('email', u.email) x
    from orders o left join auth.users u on u.id = o.owner_id order by o.status <> 'pending', o.id desc) y), '[]');
end $$;

revoke execute on function plan_waits(uuid, text[]), demo_auction(), demo_cup(tournaments), demo_limits() from public, anon, authenticated;
