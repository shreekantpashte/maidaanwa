// Rain and walkovers: fewer overs, a new target and a win without play must give the right winner, points and run rate.
import { result, shorter } from '../src/lib/fixtures.ts';
import { over } from '../src/lib/scoring.ts';
import { finish, no, ok, ORG, rpc } from './kit.mjs';
const code = await rpc(ORG, 'create_tournament', { p_name: 'Rain Cup' }), t = (f, a = {}) => rpc(ORG, f, { p_code: code, ...a }), S = () => t('tournament_state');
const [A, B] = [await t('save_side', { p_side: null, p_name: 'Reds', p_captain: '' }), await t('save_side', { p_side: null, p_name: 'Blues', p_captain: '' })];
await t('add_matches', { p_matches: [{ side1: A, side2: B }] }); await t('save_tournament', { p: { status: 'live' } });
const id = (await S()).matches[0].id, save = (p) => t('save_match', { p_match: id, p }), name = (x) => x === A ? 'Reds' : 'Blues';
const now = async () => { const s = await S(), m = s.matches.find((x) => x.id === id), r = Object.fromEntries(s.table.map((x) => [x.name, x])); return { m, says: result(m, name, 10), nrr: r.Reds.nrr, blue: r.Blues.nrr, pts: [r.Reds.pts, r.Blues.pts], r }; };
const is = async (why, says, nrr, pts) => { const x = await now(); ok(x.says === says && x.nrr === nrr && x.blue === -nrr && x.pts.join() === pts, `${why}: ${JSON.stringify([x.says, x.nrr, x.blue, x.pts])}`); };

// all out in a match of 5 overs: 12 an over against 8, not 3 against 8
await save({ status: 'done', bat_first: A, overs: 5, r1: 60, w1: 10, b1: 28, r2: 40, w2: 3, b2: 30 }); await is('all out, 5 overs', 'Reds won by 20 runs', 4, '2,0');
ok(shorter((await now()).m) === '5 overs a side', 'everyone sees the shorter match');
await no(save({ b2: 36 }), 'already batted more than 5 overs'); await no(save({ overs: 21 }), 'can only be shorter'); await no(save({ overs: 0 }), 'more than 0 overs'); await no(save({ target: 0 }), 'match_target');
await save({ overs: 20 }); ok((await now()).m.overs === null, 'the normal length is not a shorter match');

// 160 in 20 overs, then the second team has 10 overs and needs 90
const rain = { status: 'done', bat_first: A, overs: 10, target: 90, r1: 160, w1: 5, b1: 120, w2: 4, b2: 60 };
await no(save({ ...rain, target: null, r2: 80 }), 'Enter the new target too'); await no(save({ ...rain, r2: 80, b2: 66 }), 'at most 10 overs');
await save({ ...rain, r2: 80 }); await is('below the target', 'Reds won by 9 runs (new target 90)', .9, '2,0');
await save({ ...rain, r2: 89 }); await is('one below', 'Match tied', 0, '1,1');
await save({ ...rain, r2: 91, b2: 54 }); await is('target reached with fewer runs than the first team', 'Blues won by 6 wickets (new target 90)', Number((8.9 - 91 / 9).toFixed(3)), '0,2');
// the same with the second team of the list batting first
await save({ ...rain, bat_first: B, r1: 91, w1: 4, b1: 54, r2: 160, w2: 5, b2: 120 }); await is('other way round', 'Reds won by 6 wickets (new target 90)', Number((91 / 9 - 8.9).toFixed(3)), '2,0');

// walkover
await no(save({ status: 'no_result', walkover: true, winner: null }), 'choose which team gets the win');
await save({ status: 'no_result', walkover: true, winner: B }); await is('walkover: points, no run rate', 'Blues won by walkover', 0, '0,2');
let x = await now(); ok(x.r.Reds.lost === 1 && x.r.Reds.none === 0 && x.r.Blues.won === 1 && x.r.Blues.played === 1 && x.m.r1 === null && x.m.target === null && x.m.changes.at(-1).now.walkover === true, 'one win, one loss, no score, in the history');
await save({ status: 'no_result', walkover: false }); await is('plain no result', 'No result', 0, '1,1'); ok((await now()).m.winner === null, 'nobody wins');
await t('add_matches', { p_matches: [{ stage: 'final', side1: A, side2: B }] }); await no(save({ status: 'no_result', walkover: true, winner: B }), 'next round is already made');
const f = (await S()).matches.find((m) => m.stage === 'final').id; await t('save_match', { p_match: f, p: { status: 'no_result', walkover: true, winner: A } }); ok(result((await S()).matches.find((m) => m.id === f), name, 10) === 'Reds won by walkover', 'knockout walkover');

// ball by ball: both innings stop at the overs of this match, the second one also at the new target
const cup = await rpc(ORG, 'create_tournament', { p_name: 'Rain balls' }), u = (fn, a = {}) => rpc(ORG, fn, { p_code: cup, ...a }), ids = []; await u('save_tournament', { p: { overs: 3, status: 'live' } });
for (const n of ['R', 'B']) { const s = await u('save_side', { p_side: null, p_name: n + n, p_captain: '' }); ids.push(s); await u('add_members', { p_side: s, p_members: [1, 2, 3].map((i) => ({ name: n + i })) }); }
await u('add_matches', { p_matches: [{ side1: ids[0], side2: ids[1] }] }); const s = await u('tournament_state'), m = s.matches[0].id, P = s.sides.map((d) => d.members.map((p) => p.id));
await u('set_lineup', { p_match: m, p_members: P.flat() }); await u('save_match', { p_match: m, p: { bat_first: ids[0] } });
const card = () => u('match_card', { p_match: m }), ball = async (n, bat) => u('score_ball', { p_match: m, p_after: (await card()).balls.at(-1)?.id ?? null, p: { innings: n, striker: P[n - 1][0], non_striker: P[n - 1][1], bowler: P[2 - n][0], bat } }), set = (p) => u('save_match', { p_match: m, p });
for (let i = 0; i < 12; i++) await ball(1, 1); await set({ overs: 2 }); await no(ball(1, 1), 'innings is over'); let c = await card(); ok(c.match.overs === 2 && over(c.balls, 1, 2, 10) === 'All overs bowled', 'first innings cut to 2 overs');
await no(set({ overs: 1 }), 'Enter the new target too'); await set({ overs: 1, target: 8 }); await ball(2, 4); await ball(2, 3); c = await card(); ok(over(c.balls, 2, 1, 10, 99, 8) === '', '7 of 8'); await ball(2, 1); c = await card();
ok(over(c.balls, 2, 1, 10, 99, 8) === 'Target reached', 'new target reached'); await no(ball(2, 1), 'innings is over'); await set({ status: 'done' }); const y = (await u('tournament_state')).matches[0]; ok(y.winner === ids[1] && y.r1 === 12 && y.r2 === 8, 'winner with fewer runs');
finish();
