// A backup is only worth something when it can be restored: delete everything, run the file, compare.
import { readFileSync } from 'fs';
import { backupSql } from '../src/lib/backup.ts';
import worker from '../cloudflare/worker.js';
import { db, finish, no, ok, ORG, OTHER, rpc, setup } from './kit.mjs';
await no(rpc(null, 'backup'), 'permission denied'); await no(rpc(ORG, 'backup'), 'owner'); await db.exec(`insert into admins values ('${ORG}')`);
const { code } = await setup(2, 'A'.repeat(12)); await rpc(ORG, 'start_auction', { p_code: code, p_practice: false }).catch(() => {});
const s = (await rpc(null, 'auction_state', { p_code: code })); await db.query('update players set pic = $1 where id = $2', ['data:image/png;base64,AAAA', s.players[0].id]);
const t = await rpc(OTHER, 'create_tournament', { p_name: "O'Neil's Cup \\ 'x' मैदान" }), sides = [];
for (const n of ['Reds', 'Blues']) { const id = await rpc(OTHER, 'save_side', { p_code: t, p_side: null, p_name: n, p_captain: '' }); sides.push(id); await rpc(OTHER, 'add_members', { p_code: t, p_side: id, p_members: [1, 2, 3].map((i) => ({ name: n + i })) }); }
await rpc(OTHER, 'add_matches', { p_code: t, p_matches: [{ side1: sides[0], side2: sides[1] }] });
await db.exec(`insert into balls (match_id, innings, striker, non_striker, bowler, bat) select m.id, 1, a.id, b.id, c.id, 1 from (select id from matches limit 1) m, (select id from members where name = 'Reds1') a, (select id from members where name = 'Reds2') b, (select id from members where name = 'Blues1') c, generate_series(1, 2300)`);
await no(rpc(ORG, 'backup', { p_table: 'pg_authid' }), 'No such table');
const { sql, count } = await backupSql((f, a) => rpc(ORG, f, a)), { tables } = await rpc(ORG, 'backup');
const all = async () => { const o = {}; for (const x of tables) o[x] = (await db.query(`select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text), '[]') j from ${x} x`)).rows[0].j; return JSON.stringify(o); };
const before = await all(); ok(count > 2320 && tables.includes('orders') && !tables.includes('help_topics'), 'rows ' + count);
await db.exec(sql); ok(await all() === before, 'running it on a full database changes nothing');
await rpc(OTHER, 'delete_tournament', { p_code: t }); ok(await all() !== before, 'deleted'); await db.exec(sql); ok(await all() === before, 'one event is back');
await db.exec(`truncate ${tables.join(', ')} cascade`); await db.exec(sql); ok(await all() === before, 'everything is back');

// the timed job on Cloudflare
const real = globalThis.fetch, env = { PAGES: { fetch: async () => Response.json({ url: 'https://db', key: 'k' }) } }; let seen;
globalThis.fetch = async (u, o) => { seen = [u, o.method, o.headers.apikey]; return new Response('{}'); }; await worker.scheduled(null, env); ok(seen.join() === 'https://db/rest/v1/rpc/public_events,POST,k', String(seen));
globalThis.fetch = async () => new Response('', { status: 540 }); await no(worker.scheduled(null, env), '540'); globalThis.fetch = real;
// videos in parts, as iPhones ask for them
const film = Uint8Array.from({ length: 1000 }, (_, i) => i % 251), pages = { PAGES: { fetch: async (r) => typeof r === 'string' ? Response.json({ videos: { '/videos/a.mp4': 1000 } }) : new Response(new ReadableStream({ start(c) { for (let i = 0; i < 1000; i += 64) c.enqueue(film.slice(i, i + 64)); c.close(); } }), { headers: { etag: '"a"' } }) } };
const get = async (range, more = {}) => { const r = await worker.fetch(new Request('https://x/videos/a.mp4', { headers: { ...(range && { range }), ...more } }), pages), b = new Uint8Array(await r.arrayBuffer()); return [r.status, b, r.headers.get('content-range')]; };
for (const [range, a, b] of [['bytes=0-1', 0, 1], ['bytes=0-', 0, 999], ['bytes=100-299', 100, 299], ['bytes=63-64', 63, 64], ['bytes=128-191', 128, 191], ['bytes=990-5000', 990, 999], ['bytes=-10', 990, 999]]) { const [s, x, h] = await get(range); ok(s === 206 && h === `bytes ${a}-${b}/1000` && Buffer.compare(Buffer.from(x), Buffer.from(film.slice(a, b + 1))) === 0, range + ' ' + s + ' ' + h + ' ' + x.length); }
ok((await get())[1].length === 1000 && (await get())[0] === 200 && (await get('bytes=0-1', { 'if-range': '"old"' }))[0] === 200 && (await get('bytes=1000-'))[0] === 416, 'whole file, a newer file, and too far');
ok(/"directory": "\.\/dist"/.test(readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8')), 'the pages come from dist');
finish();
