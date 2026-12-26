// The Demo page: every account can try all three parts, also with a plan for something else, and a demo never becomes a free event.
import { DEMO } from '../src/lib/plans.ts';
import { db, finish, no, ok, ORG, OTHER, rpc } from './kit.mjs';
const A = '00000000-0000-0000-0000-000000000009'; await db.exec(`insert into auth.users values ('${A}'); insert into admins values ('${A}')`);
await rpc(A, 'save_payment', { p_upi: 'boss@upi', p_payee: 'Boss', p_contact: '' });
const buy = async (service, utr) => { await rpc(ORG, 'place_order', { p_service: service, p_utr: utr }); await rpc(A, 'decide_order', { p_order: (await rpc(ORG, 'my_plans')).orders[0].id, p_ok: true }); };
const demo = (kind, uid = ORG) => rpc(uid, 'start_demo', { p_kind: kind }), state = (code) => rpc(null, 'auction_state', { p_code: code }), free = async () => (await rpc(ORG, 'my_plans')).can;
await no(demo('auction', null), 'permission'); await no(rpc(null, 'my_demos'), 'permission'); await no(demo('x'), 'Choose auction');
for (const f of ['demo_cup', 'demo_stays', 'tournament_lock']) ok(!(await db.query(`select has_function_privilege('authenticated', oid, 'execute') h from pg_proc where proname = '${f}'`)).rows[0].h, f + ' is internal');

const list = (from, n, grp) => Array.from({ length: n }, (_, i) => ({ name: `Player ${from + i}`, role: 'Batter', ...(grp && { grp: 'ABC'[i % 3] }) }));
/** The customer types own teams and players, as in a real event. */
const fillAuction = async (code, teams = DEMO.teams) => { for (let i = 1; i <= teams; i++) await rpc(ORG, 'add_team', { p_code: code, p_name: `Team ${i}`, p_captain: `Captain ${i}` }); await rpc(ORG, 'add_players', { p_code: code, p_players: list(1, teams * 6, true) }); };
const fillCup = async (code, teams = DEMO.teams) => {
  const ids = []; for (let i = 1; i <= teams; i++) { ids.push(await rpc(ORG, 'save_side', { p_code: code, p_side: null, p_name: `Team ${i}`, p_captain: '' })); await rpc(ORG, 'add_members', { p_code: code, p_side: ids.at(-1), p_members: list(i * 100, 6) }); }
  const pairs = ids.flatMap((a, i) => ids.slice(i + 1).map((b) => ({ side1: a, side2: b }))); await rpc(ORG, 'add_matches', { p_code: code, p_matches: pairs });
  const q = await rpc(ORG, 'tournament_state', { p_code: code }); for (const m of q.matches) await rpc(ORG, 'set_lineup', { p_code: code, p_match: m.id, p_members: q.sides.filter((x) => [m.side1, m.side2].includes(x.id)).flatMap((x) => x.members.map((y) => y.id)) });
};
/** Sells until the database says stop. */
const sell = async (code) => { for (let i = 0; i < 40; i++) { try { await rpc(ORG, 'next_player', { p_code: code }); } catch (e) { return e.message; } const s = await state(code); await rpc(ORG, 'organiser_bid', { p_code: code, p_team: s.teams[i % s.teams.length].id, p_lot: s.lot.id, p_amount: s.lot.next }); await db.exec(`update lots set ends_at = clock_timestamp() - interval '1 second' where status = 'open'`); await rpc(null, 'settle', { p_code: code }); } return 'no limit'; };
const over = async (d) => {             // plays until the limit; both squads are already chosen
  const t = (f, a = {}) => rpc(ORG, f, { p_code: d.code, ...a }), c = await t('match_card', { p_match: d.match }), [x, y] = c.sides.map((q) => q.members.map((p) => p.id)); await t('save_match', { p_match: d.match, p: { bat_first: c.sides[0].id, toss_winner: c.sides[0].id } });
  const ball = async (p) => t('score_ball', { p_match: d.match, p_after: (await t('match_card', { p_match: d.match })).balls.at(-1)?.id ?? null, p });
  for (let i = 0; i < DEMO.overs * 6; i++) await ball({ innings: 1, striker: x[0], non_striker: x[1], bowler: y[i < 6 ? 0 : 1], bat: 1 }); await no(ball({ innings: 1, striker: x[0], non_striker: x[1], bowler: y[0] }), 'over');
  for (let i = 0; i < 3; i++) await ball({ innings: 2, striker: y[0], non_striker: y[1], bowler: x[0], bat: 6 }); await t('save_match', { p_match: d.match, p: { status: 'done' } }); return (await t('tournament_state')).matches.find((m) => m.id === d.match);
};
// the customer of the question: paid for an auction only
await buy('auction', '111111111111'); await no(rpc(ORG, 'create_tournament', { p_name: 'Real Cup' }), 'does not have tournaments'); await no(rpc(ORG, 'create_scorebook', { p_name: 'Real Book' }), 'does not have scorecards');
const a = await demo('auction'), cup = await demo('tournament'), book = await demo('score'), can = JSON.stringify(await free());
let s = await state(a.code); ok(s.auction.demo && s.auction.status === 'setup' && !s.teams.length && !s.players.length, 'the auction is empty: own teams and players'); await no(rpc(ORG, 'start_auction', { p_code: a.code, p_practice: true }), 'at least 2 teams');
await fillAuction(a.code); await no(rpc(ORG, 'add_players', { p_code: a.code, p_players: list(90, 1, true) }), 'at most 24'); { const [t] = (await state(a.code)).teams.slice(-1); await rpc(ORG, 'remove_team', { p_code: a.code, p_team: t.id }); await no(rpc(ORG, 'start_auction', { p_code: a.code, p_practice: true }), 'exactly 6 players for each team: 18 for your teams, and you have 24'); await rpc(ORG, 'add_team', { p_code: a.code, p_name: 'Team 4', p_captain: 'Captain 4' }); }
await no(rpc(ORG, 'add_team', { p_code: a.code, p_name: 'Fifth', p_captain: 'Five' }), 'at most 4 teams'); await rpc(ORG, 'start_auction', { p_code: a.code, p_practice: true });
const said = await sell(a.code); s = await state(a.code); ok(said.includes(`after ${DEMO.players} sold`) && s.players.filter((p) => p.status === 'placed').length === DEMO.players, 'limited, although an auction plan waits: ' + said);
const sold = s.players.filter((p) => p.price), fix = (f, x) => rpc(ORG, f, { p_code: a.code, p_reason: 'not coming', ...x });       // every correction of a real auction
await fix('replace_player', { p_player: sold[0].id, p_name: 'New Person', p_role: '' }); await fix('cancel_sale', { p_player: sold[1].id }); await fix('late_players', { p_players: [{ name: 'Late Person', grp: 'A' }] }); await rpc(ORG, 'fix_name', { p_code: a.code, p_kind: 'player', p_id: sold[2].id, p_name: 'Right Name', p_extra: '' });
s = await state(a.code); ok(['New Person', 'Late Person', 'Right Name'].every((n) => s.players.some((p) => p.name === n)) && s.players.find((p) => p.id === sold[1].id).status === 'waiting' && s.auction.status === 'practice', 'corrections in the demo'); ok((await sell(a.code)).includes('after 6 sold'), 'still limited after corrections');
await rpc(ORG, 'end_practice', { p_code: a.code }); ok((await state(a.code)).players.length === 25, 'the lists stay after clearing'); await no(rpc(ORG, 'start_auction', { p_code: a.code, p_practice: false }), 'accept the rules'); await db.exec(`update teams set rules_at = now()`); await no(rpc(ORG, 'start_auction', { p_code: a.code, p_practice: false }), 'stays a demo');
for (const c of [cup, book]) { const t = await rpc(ORG, 'tournament_state', { p_code: c.code }); ok(!t.sides.length && !t.matches.length && t.tournament.overs === DEMO.overs, 'empty: own teams and players'); }
for (const c of [cup, book]) await no(rpc(ORG, 'save_tournament', { p_code: c.code, p: { overs: 3 } }), 'at most 2 overs');
for (const n of ['Team 1', 'Team 2']) await rpc(ORG, 'save_side', { p_code: cup.code, p_side: null, p_name: n, p_captain: '' }); { const x = (await rpc(ORG, 'tournament_state', { p_code: cup.code })).sides; await no(rpc(ORG, 'add_matches', { p_code: cup.code, p_matches: [{ side1: x[0].id, side2: x[1].id }] }), 'exactly 6 players in each team'); for (const y of x) await rpc(ORG, 'remove_side', { p_code: cup.code, p_side: y.id }); }
await fillCup(cup.code); await fillCup(book.code, 3); const st = await rpc(ORG, 'tournament_state', { p_code: cup.code }), first = st.matches[0].id, bk = await rpc(ORG, 'tournament_state', { p_code: book.code }); book.match = bk.matches[0].id;
await no(rpc(ORG, 'save_side', { p_code: cup.code, p_side: null, p_name: 'Fifth', p_captain: '' }), 'at most 4 teams'); await no(rpc(ORG, 'add_members', { p_code: cup.code, p_side: st.sides[0].id, p_members: list(900, 1) }), 'exactly 6 players');
const more = (x, n) => Array.from({ length: n }, () => ({ side1: x.sides[0].id, side2: x.sides[1].id })); await no(rpc(ORG, 'add_matches', { p_code: book.code, p_matches: more(bk, 1) }), 'at most 3 matches'); await no(rpc(ORG, 'add_matches', { p_code: cup.code, p_matches: more(st, 5) }), 'at most 10 matches');
for (const status of ['upcoming', 'live', 'completed']) for (const c of [cup, book]) await no(rpc(ORG, 'save_tournament', { p_code: c.code, p: { status } }), 'stays a demo');
ok(await rpc(null, 'tournament_state', { p_code: cup.code }) === null, 'nobody else sees it'); await no(rpc(ORG, 'add_helper', { p_code: cup.code, p_name: 'Sam', p_role: 'scorer' }), 'Helpers need a plan');
let m = await over({ code: cup.code, match: first }); ok(m.status === 'done' && m.winner === m.side2, 'a whole match can be finished'); ok((await rpc(ORG, 'tournament_state', { p_code: cup.code })).table[0].pts === 2, 'points table'); m = await over(book); ok(m.status === 'done', 'scorecard');
ok(JSON.stringify(await free()) === can && JSON.parse(can).auction === 1, 'the paid plan is not touched');
ok((await rpc(ORG, 'my_auctions')).length === 0 && (await rpc(ORG, 'my_tournaments')).length === 0, 'not in My events'); const mine = await rpc(ORG, 'my_demos'); ok(mine.auction.code === a.code && mine.tournament.code === cup.code && mine.score.code === book.code, 'on the Demo page');
const again = await demo('auction'); ok(again.code !== a.code && await state(a.code) === null && (await state(again.code)).teams.length === 0, 'start again'); await demo('tournament'); await demo('score'); ok((await db.query('select count(*)::int n from tournaments where demo')).rows[0].n === 2, 'one of each');
// next to the demos everything else works as before
const real = await rpc(ORG, 'create_auction', { p_name: 'Real one' }); ok((await rpc(ORG, 'my_auctions'))[0].code === real, 'real events are listed');
await demo('tournament', OTHER); await rpc(OTHER, 'create_tournament', { p_name: 'My own cup' }); await no(rpc(OTHER, 'create_tournament', { p_name: 'Second' }), 'one private'); await demo('score', OTHER); await no(rpc(OTHER, 'delete_tournament', { p_code: (await rpc(ORG, 'my_demos')).tournament.code }), 'not yours');
const own = await demo('auction', A); ok((await state(own.code)).auction.demo, 'the site owner too'); await db.exec('delete from pay_settings'); const last = (await demo('auction')).code; await fillAuction(last, 2); await rpc(ORG, 'start_auction', { p_code: last, p_practice: true }); ok((await sell(last)).includes('free demo'), 'limited while payments are off');
finish();
