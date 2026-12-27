// The real supabase/schema.sql in an in-memory Postgres, with the few Supabase parts it needs.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'fs';

export async function makeDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    grant usage on schema public to anon, authenticated;
    create schema auth; create schema realtime;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create schema storage; grant usage on schema storage to authenticated;
    create table storage.buckets (id text primary key, name text, public boolean);
    create table storage.objects (bucket_id text, name text); alter table storage.objects enable row level security; grant select on storage.objects to authenticated;
    create table realtime.sent (topic text);
    create function realtime.send(payload jsonb, event text, topic text, private boolean) returns void language sql as $$ insert into realtime.sent values (topic) $$;
  `);
  for (const f of ['schema', 'tournaments', 'payments', 'plan-year', 'corrections', 'scoring', 'free-demo', 'refunds', 'partners', 'demos', 'listing', 'records', 'short-matches', 'playoffs', 'backup', 'draw']) await db.exec(readFileSync(new URL(`../supabase/${f}.sql`, import.meta.url), 'utf8'));

  // Call a function the way a browser does: as anon, or as a signed-in user. One transaction, like Supabase.
  const rpc = (uid, fn, args = {}) => db.transaction(async (tx) => {
    if (!/^\w+$/.test(fn) || Object.keys(args).some((k) => !/^\w+$/.test(k))) throw new Error('bad name');
    const { rows: [f] } = await tx.query('select proretset from pg_proc where proname = $1', [fn]);
    await tx.query(`select set_config('app.uid', $1, true)`, [uid ?? '']);
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
    const keys = Object.keys(args);
    const { rows } = await tx.query(`select ${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) r`, keys.map((k) => args[k]));
    return f?.proretset ? rows.map((x) => x.r) : rows[0]?.r ?? null;
  });
  return { db, rpc };
}
