-- A backup for the site owner, because the free plan of Supabase makes none.
-- Run after playoffs.sql; running it again does no harm.

-- Without a table: the names of all tables. With one: its rows, a part at a time; next = null after the last part.
create or replace function backup(p_table text default null, p_from int default 0) returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare part int; keys text; list jsonb;
begin
  perform only_admin();
  if p_table is null then return jsonb_build_object(
    'tables', (select jsonb_agg(tablename order by tablename) from pg_tables where schemaname = 'public' and tablename <> 'help_topics'),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', email) order by id), '[]') from auth.users)); end if;
  if not exists (select 1 from pg_tables where schemaname = 'public' and tablename = p_table) then raise exception 'No such table'; end if;
  part := case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = p_table and column_name = 'pic') then 100 else 1000 end;      -- pictures are big
  select string_agg(quote_ident(a.attname), ', ' order by array_position(i.indkey::int2[], a.attnum)) into keys from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
    where i.indrelid = ('public.' || quote_ident(p_table))::regclass and i.indisprimary;
  execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from (select * from %I order by %s limit %s offset %s) x', p_table, coalesce(keys, '1'), part, greatest(p_from, 0)) into list;
  return jsonb_build_object('rows', list, 'next', case when jsonb_array_length(list) = part then p_from + part end);
end $$;

revoke execute on function backup(text, int) from public, anon, authenticated;
grant execute on function backup(text, int) to authenticated;
