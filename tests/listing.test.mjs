// The public list: off at the start, only the organiser can switch it on, and it never shows more than names, dates and scores.
import { db, finish, no, ok, ORG, OTHER, rpc } from './kit.mjs';
const A = '00000000-0000-0000-0000-000000000009'; await db.exec(`insert into auth.users values ('${A}'); insert into admins values ('${A}')`);
await rpc(A, 'save_payment', { p_upi: 'boss@upi', p_payee: 'Boss', p_contact: '' });
const buy = async (service, utr) => { await rpc(ORG, 'place_order', { p_service: service, p_utr: utr }); await rpc(A, 'decide_order', { p_order: (await rpc(ORG, 'my_plans')).orders[0].id, p_ok: true }); };
const list = (c, on, uid = ORG) => rpc(uid, 'set_listed', { p_code: c, p_on: on }), all = async (uid = null) => (await rpc(uid, 'public_events')).events, one = async (c) => (await all()).find((e) => e.code === c);
const auction = await rpc(ORG, 'create_auction', { p_name: 'Night Auction' });
await no(list(auction, true), 'needs a plan'); await no(list(auction, true, null), 'permission'); await no(list(auction, true, OTHER), 'not yours'); await no(list('nothing', true), 'not yours'); await no(list(auction, false, OTHER), 'not yours'); await no(list(auction, true, A), 'not yours');
await buy('full', '111111111111'); ok(!(await all()).length, 'nothing is listed by itself');
await list(auction, true); let e = await one(auction); ok(e.state === 'upcoming' && e.kind === 'auction' && e.name === 'Night Auction', 'a listed auction'); ok((await rpc(null, 'auction_state', { p_code: auction })).auction.listed === true, 'the organiser page knows it');
await list(auction, false); ok(!await one(auction), 'hidden again'); await list(auction, true);
const set = (sql) => db.exec(`update auctions set ${sql} where code = '${auction}'`);
await set(`event_at = now() - interval '9 days'`); ok(!await one(auction), 'an old auction that never started leaves the list'); await set(`event_at = now() + interval '2 days'`); ok(await one(auction), 'back with a new date');
await db.exec(`alter table auctions disable trigger user`); await set(`status = 'live'`); ok((await one(auction)).state === 'finished', 'live without a step for 12 hours is not live');
await db.exec(`insert into log (auction_id, kind) select id, 'resume' from auctions where code = '${auction}'`); ok((await one(auction)).state === 'live', 'live'); await db.exec(`alter table auctions enable trigger user`);

const cup = await rpc(ORG, 'create_tournament', { p_name: 'Sunday Cup' }), save = (p) => rpc(ORG, 'save_tournament', { p_code: cup, p });
await list(cup, true); ok(!await one(cup), 'a draft stays private, also with the tick');
const ids = []; for (const n of ['Reds', 'Blues']) { ids.push(await rpc(ORG, 'save_side', { p_code: cup, p_side: null, p_name: n, p_captain: 'Secret Captain' })); await rpc(ORG, 'add_members', { p_code: cup, p_side: ids.at(-1), p_members: [{ name: 'Secret Player', role: '' }, { name: 'Other Player', role: '' }] }); }
await save({ status: 'live', starts_on: '2020-01-01' }); ok((await one(cup)).state === 'live' && (await one(cup)).teams === 2, 'live, no last day'); await save({ ends_on: '2020-01-02' }); ok((await one(cup)).state === 'finished', 'over by its last day'); await save({ ends_on: null });
await rpc(ORG, 'add_matches', { p_code: cup, p_matches: [{ stage: 'final', side1: ids[0], side2: ids[1] }] }); const m = (await rpc(ORG, 'tournament_state', { p_code: cup })).matches[0].id, match = (p) => rpc(ORG, 'save_match', { p_code: cup, p_match: m, p });
await match({ status: 'live', bat_first: ids[0], r1: 40, w1: 2, b1: 30 }); e = await one(cup); ok(e.matches.length === 1 && e.matches[0].r1 === 40 && e.matches[0].name2 === 'Blues' && e.champion === null, 'the live score');
await match({ status: 'done', r2: 30, w2: 5, b2: 30 }); await save({ status: 'completed' }); e = await one(cup); ok(e.state === 'finished' && e.champion === 'Reds' && !e.matches.length, 'the champion');
const text = JSON.stringify(await rpc(null, 'public_events')); ok(!/Secret|owner|Player"/.test(text), 'no player, captain or organiser in the list'); ok((await rpc(null, 'public_events')).admin === false && (await rpc(A, 'public_events')).admin === true, 'only the site owner sees Take out');
await save({ status: 'draft' }); ok(!await one(cup), 'a draft again: gone'); await save({ status: 'completed' });
await list(cup, false, A); ok(!await one(cup), 'taken out by the site owner'); await no(list(cup, true), 'took this event out'); await list(cup, false); await no(list(cup, true), 'took this event out');
const d = await rpc(ORG, 'start_demo', { p_kind: 'tournament' }); await no(list(d.code, true), 'demo is private');
for (const t of ['auctions', 'tournaments']) await no((async () => db.transaction(async (tx) => { await tx.exec('set local role anon'); await tx.query(`select listed from ${t}`).then((r) => { if (!r.rows.length) throw new Error('no rows'); }); }))(), 'permission denied');
finish();
