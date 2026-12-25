// The free demo: useful to try, useless as a free event, also with many accounts. And the revenue report.
import { DEMO, PLANS } from '../src/lib/plans.ts';
import { paymentsCsv, revenue } from '../src/lib/revenue.ts';
import { db, finish, no, ok, ORG, OTHER, rpc, setup } from './kit.mjs';
const A = '00000000-0000-0000-0000-000000000009'; await db.exec(`insert into auth.users values ('${A}'); insert into admins values ('${A}')`);
const [x, y] = [(await setup(2, 'AABBBBBCCCCC')).code, (await setup(2, 'AABBBBBCCCCC')).code];
const next = (code) => rpc(ORG, 'next_player', { p_code: code }), out = () => db.exec(`update lots set ends_at = clock_timestamp() - interval '1 second' where status = 'open'`), placed = async (code) => (await rpc(null, 'auction_state', { p_code: code })).players.filter((p) => p.status === 'placed').length;
/** Sells until the database says stop, or everybody has a team. */
const run = async (code) => { for (let i = 0; i < 60; i++) { try { await next(code); } catch (e) { return e.message; } await out(); await rpc(null, 'settle', { p_code: code }); if (await placed(code) === 12) return 'all'; } return 'loop'; };
const practice = (code) => rpc(ORG, 'start_auction', { p_code: code, p_practice: true });
await practice(x); ok(await run(x) === 'all', 'payments off: no limit'); await rpc(ORG, 'end_practice', { p_code: x });
await rpc(A, 'save_payment', { p_upi: 'boss@upi', p_payee: 'Boss', p_contact: '' });
await practice(x); const said = await run(x); ok(said.includes(`after ${DEMO.players} sold players`) && await placed(x) === DEMO.players, said + await placed(x)); await rpc(ORG, 'end_practice', { p_code: x });

// one private tournament, two overs, no helpers
const cup = await rpc(ORG, 'create_tournament', { p_name: 'Demo Cup' }), t = (f, a = {}) => rpc(ORG, f, { p_code: cup, ...a });
await no(rpc(ORG, 'create_tournament', { p_name: 'Second' }), 'one private tournament'); await no(rpc(ORG, 'create_scorebook', { p_name: 'Second' }), 'one private tournament'); await no(t('add_helper', { p_name: 'Sam', p_role: 'scorer' }), 'Helpers need a plan');
const P = []; for (const n of ['AA', 'BB']) { const s = await t('save_side', { p_side: null, p_name: n, p_captain: '' }); await t('add_members', { p_side: s, p_members: [1, 2, 3].map((k) => ({ name: n + k })) }); P.push(s); }
await t('add_matches', { p_matches: [{ side1: P[0], side2: P[1] }] }); const s = await t('tournament_state'), m = s.matches[0].id, who = P.map((id) => s.sides.find((q) => q.id === id).members.map((p) => p.id)); await t('set_lineup', { p_match: m, p_members: who.flat() }); await t('save_match', { p_match: m, p: { bat_first: P[0] } });
const ball = async (p = {}) => t('score_ball', { p_match: m, p_after: (await t('match_card', { p_match: m })).balls.at(-1)?.id ?? null, p: { innings: 1, striker: who[0][0], non_striker: who[0][1], bowler: who[1][0], ...p } });
await ball({ kind: 'wide', extra: 1 }); for (let i = 0; i < DEMO.overs * 6; i++) await ball(); await no(ball(), `after ${DEMO.overs} overs`); await ball({ kind: 'end' }); await ball({ innings: 2, striker: who[1][0], non_striker: who[1][1], bowler: who[0][0] });

// a plan opens everything, also before it is used
const buy = async (service, utr, uid = ORG) => { await rpc(uid, 'place_order', { p_service: service, p_utr: utr }); await rpc(A, 'decide_order', { p_order: (await rpc(uid, 'my_plans')).orders[0].id, p_ok: true }); };
await buy('full', '111111111111'); await practice(y); ok(await run(y) === 'all', 'a paid customer practises the whole auction'); await rpc(ORG, 'end_practice', { p_code: y });
await t('add_helper', { p_name: 'Sam', p_role: 'scorer' }); await rpc(ORG, 'create_tournament', { p_name: 'Second' });
await rpc(ORG, 'start_auction', { p_code: y, p_practice: false }); await t('save_tournament', { p: { status: 'live' } }); await practice(x); ok((await run(x)).includes('free demo'), 'one plan is for one auction'); await no(rpc(ORG, 'create_tournament', { p_name: 'Third' }), 'one private');
await t('save_tournament', { p: { status: 'draft' } }); for (let i = 0; i < 1; i++) await t('add_helper', { p_name: 'Tom', p_role: 'scorer' });   // paid, only hidden
await buy('score', '222222222222', OTHER); const b = await rpc(OTHER, 'create_scorebook', { p_name: 'Book' }); await rpc(OTHER, 'add_helper', { p_code: b, p_name: 'Sam', p_role: 'scorer' });
await rpc(A, 'create_tournament', { p_name: 'Own 1' }); await rpc(A, 'create_tournament', { p_name: 'Own 2' });
for (const f of ['plan_waits', 'demo_cup', 'demo_auction', 'demo_limits']) ok(!(await db.query(`select has_function_privilege('authenticated', oid, 'execute') h from pg_proc where proname = '${f}'`)).rows[0].h, f + ' is internal');

// ── the report
const o = (id, service, amount, status, decided_at, more = {}) => ({ id, service, amount, status, decided_at, created_at: '2026-12-01T00:00:00Z', utr: '012345678901', auction: null, tournament: null, email: 'a@x', ...more });
const r = revenue([o(1, 'full', 1999, 'approved', '2026-12-31T19:00:00Z', { auction: 'a' }), o(2, 'auction', 999, 'approved', '2026-12-31T18:00:00Z', { email: 'b@x' }), o(3, 'score', 499, 'pending', null), o(4, 'score', 499, 'rejected', '2026-12-02T00:00:00Z'), o(5, 'auction', 899, 'approved', '2026-12-05T00:00:00Z')]);
ok(r.total.sum === 3897 && r.total.count === 3 && r.waiting.sum === 499 && r.refused.sum === 499 && r.unused.sum === 1898 && r.customers === 2, 'only approved payments are revenue');
ok(r.months.map((q) => q.month + ':' + q.sum).join() === '2027-01:1999,2026-12:1898', 'months in India time: ' + JSON.stringify(r.months)); ok(r.plans.length === PLANS.length + 1 && r.plans.reduce((n, q) => n + q.sum, 0) === r.total.sum && r.months.every((q) => q.plans.reduce((n, z) => n + z, 0) === q.sum), 'plans and months add up');
const w = revenue([o(1, 'pack6', 7499, 'approved', '2026-12-05T00:00:00Z', { gone: 0 }), o(2, 'pack3', 4499, 'approved', '2026-12-05T00:00:00Z', { gone: 1 }), o(3, 'full', 1799, 'approved', '2026-12-05T00:00:00Z', { share: 300, tournament: 't' }), o(4, 'full', 1799, 'approved', '2026-12-05T00:00:00Z', { share: 300 })]);
ok(w.plans.find((q) => q.name === 'Packages').sum === 11998 && w.months[0].plans.at(-1) === 11998 && w.unused.sum === 7499 + 1799 && w.shares.sum === 300 && w.shares.count === 1, 'packages and shares: ' + JSON.stringify(w));
ok(paymentsCsv([o(1, 'full', 1999, 'approved', null, { email: '=1+1' })]).includes(`"'=1+1"`), 'no formulas in the Excel file'); ok((await rpc(A, 'admin_orders')).every((q) => 'decided_at' in q), 'the report knows the day');
finish();
