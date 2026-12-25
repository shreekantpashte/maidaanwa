-- An approved plan must be used within 1 year. Run after payments.sql; running it again does no harm.
-- It replaces two functions of payments.sql. An auction or tournament that already used its plan keeps working.

create or replace function use_plan() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not must_pay(new.owner_id) then return new; end if;
  if tg_table_name = 'auctions' then
    update orders set auction = new.code where id = (select id from orders where owner_id = new.owner_id and status = 'approved' and decided_at > now() - interval '1 year' and auction is null
      order by service, id limit 1 for update);        -- 'auction' before 'full'
  else
    if exists (select 1 from orders where tournament = new.code) then return new; end if;                -- hidden and published again
    update orders set tournament = new.code where id = (select id from orders where owner_id = new.owner_id and status = 'approved' and decided_at > now() - interval '1 year' and service = 'full' and tournament is null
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
    'can', (select jsonb_build_object('auction', count(*) filter (where auction is null), 'tournament', count(*) filter (where service = 'full' and tournament is null))
            from orders where owner_id = auth.uid() and status = 'approved' and decided_at > now() - interval '1 year'),
    'orders', coalesce((select jsonb_agg(to_jsonb(o) - 'owner_id' || jsonb_build_object('until', o.decided_at + interval '1 year') order by o.id desc) from orders o where o.owner_id = auth.uid()), '[]'));
end $$;
