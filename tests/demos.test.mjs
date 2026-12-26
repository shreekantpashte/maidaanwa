// The Demo page: every account can try all three parts, also with a plan for something else, and a demo never becomes a free event.
import { DEMO } from '../src/lib/plans.ts';
import { db, finish, no, ok, ORG, OTHER, rpc } from './kit.mjs';
const A = '00000000-0000-0000-0000-000000000009'; await db.exec(`insert into auth.users values ('${A}'); insert into admins values ('${A}')`);
await rpc(A, 'save_payment', { p_upi: 'boss@upi', p_payee: 'Boss', p_contact: '' });
const buy = async (service, utr) => { await rpc(ORG, 'place_order', { p_service: service, p_utr: utr }); await rpc(A, 'decide_order', { p_order: (await rpc(ORG, 'my_plans')).orders[0].id, p_ok: true }); };
const demo = (kind, uid = ORG) => rpc(uid, 'start_demo', { p_kind: kind }), state = (code) => rpc(null, 'auction_state', { p_code: code }), free = async () => (await rpc(ORG, 'my_plans')).can;
await no(demo('auction', null), 'permission'); await no(rpc(null, 'my_demos'), 'permission'); await no(demo('x'), 'Choose auction');
for (const f of ['demo_cup', 'demo_stays', 'tournament_lock']) ok(!(await db.query(`select has_function_privilege('authenticated', oid, 'execute') h from pg_proc where proname = '${f}'`)).rows[0].h, f + ' is internal');

/** Sells until the database says stop. */
const sell = async (code) => { for (let i = 0; i < 40; i++) { try { await rpc(ORG, 'next_player', { p_code: code }); } catch (e) { return e.message; } const s = await state(code); await rpc(ORG, 'organiser_bid', { p_code: code, p_team: s.teams[i % 4].id, p_lot: s.lot.id, p_amount: s.lot.next }); await db.exec(`update lots set ends_at = clock_timestamp() - interval '1 second' where status = 'open'`); await rpc(null, 'settle', { p_code: code }); } return 'no limit'; };
const over = async (d) => {             // plays until the limit; both squads are already chosen
  const t = (f, a = {}) => rpc(ORG, f, { p_code: d.code, ...a }), c = await t('match_card', { p_match: d.match }), [x, y] = c.sides.map((q) => q.members.map((p) => p.id)); await t('save_match', { p_match: d.match, p: { bat_first: c.sides[0].id, toss_winner: c.sides[0].id } });
  const ball = async (p) => t('score_ball', { p_match: d.match, p_after: (await t('match_card', { p_match: d.match })).balls.at(-1)?.id ?? null, p });
  for (let i = 0; i < DEMO.overs * 6; i++) await ball({ innings: 1, striker: x[0], non_striker: x[1], bowler: y[i < 6 ? 0 : 1], bat: 1 }); await no(ball({ innings: 1, striker: x[0], non_striker: x[1], bowler: y[0] }), 'over');
  for (let i = 0; i < 3; i++) await ball({ innings: 2, striker: y[0], non_striker: y[1], bowler: x[0], bat: 6 }); await t('save_match', { p_match: d.match, p: { status: 'done' } }); return (await t('tournament_state')).matches.find((m) => m.id === d.match);
};
// the customer of the question: paid for an auction only
await buy('auction', '111111111111'); await no(rpc(ORG, 'create_tournament', { p_name: 'Real Cup' }), 'does not have tournaments'); await no(rpc(ORG, 'create_scorebook', { p_name: 'Real Book' }), 'does not have scorecards');
const a = await demo('auction'), cup = await demo('tournament'), book = await demo('score'), can = JSON.stringify(await free());
let s = await state(a.code); ok(s.auction.demo && s.auction.status === 'practice' && s.teams.length === 4 && s.players.length === 24, 'the auction is ready to press Next player');
const said = await sell(a.code); s = await state(a.code); ok(said.includes(`after ${DEMO.players} sold`) && s.players.filter((p) => p.status === 'placed').length === DEMO.players, 'limited, although an auction plan waits: ' + said);
await rpc(ORG, 'end_practice', { p_code: a.code }); await no(rpc(ORG, 'start_auction', { p_code: a.code, p_practice: false }), 'accept the rules'); await db.exec(`update teams set rules_at = now()`); await no(rpc(ORG, 'start_auction', { p_code: a.code, p_practice: false }), 'stays a demo');
const st = await rpc(ORG, 'tournament_state', { p_code: cup.code }), first = st.matches[0].id; ok(st.sides.length === 4 && st.matches.length === 6 && st.matches.every((m) => m.players.length === 12) && st.tournament.overs === DEMO.overs, 'the tournament is ready to score');
for (const status of ['upcoming', 'live', 'completed']) for (const c of [cup, book]) await no(rpc(ORG, 'save_tournament', { p_code: c.code, p: { status } }), 'stays a demo');
ok(await rpc(null, 'tournament_state', { p_code: cup.code }) === null, 'nobody else sees it'); await no(rpc(ORG, 'add_helper', { p_code: cup.code, p_name: 'Sam', p_role: 'scorer' }), 'Helpers need a plan');
let m = await over({ code: cup.code, match: first }); ok(m.status === 'done' && m.winner === m.side2, 'a whole match can be finished'); ok((await rpc(ORG, 'tournament_state', { p_code: cup.code })).table[0].pts === 2, 'points table'); m = await over(book); ok(m.status === 'done', 'scorecard');
ok(JSON.stringify(await free()) === can && JSON.parse(can).auction === 1, 'the paid plan is not touched');
ok((await rpc(ORG, 'my_auctions')).length === 0 && (await rpc(ORG, 'my_tournaments')).length === 0, 'not in My events'); const mine = await rpc(ORG, 'my_demos'); ok(mine.auction.code === a.code && mine.tournament.code === cup.code && mine.score.match === book.match, 'on the Demo page');
const again = await demo('auction'); ok(again.code !== a.code && await state(a.code) === null && (await state(again.code)).auction.status === 'practice', 'start again'); await demo('tournament'); await demo('score'); ok((await db.query('select count(*)::int n from tournaments where demo')).rows[0].n === 2, 'one of each');
// next to the demos everything else works as before
const real = await rpc(ORG, 'create_auction', { p_name: 'Real one' }); ok((await rpc(ORG, 'my_auctions'))[0].code === real, 'real events are listed');
await demo('tournament', OTHER); await rpc(OTHER, 'create_tournament', { p_name: 'My own cup' }); await no(rpc(OTHER, 'create_tournament', { p_name: 'Second' }), 'one private'); await demo('score', OTHER); await no(rpc(OTHER, 'delete_tournament', { p_code: (await rpc(ORG, 'my_demos')).tournament.code }), 'not yours');
const own = await demo('auction', A); ok((await state(own.code)).auction.demo, 'the site owner too'); await db.exec('delete from pay_settings'); await demo('auction'); ok((await sell((await rpc(ORG, 'my_demos')).auction.code)).includes('free demo'), 'limited while payments are off');
finish();
