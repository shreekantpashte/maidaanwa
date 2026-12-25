// Tournaments: who may do what, fixtures, results, points table and knockout rounds, against the real SQL.
import { balls, groupMatches, nextRound, overs, result, roundRobin, timeOf } from '../src/lib/fixtures.ts';
import { db, finish, no, ok, ORG, OTHER, rpc, setup, timeUp } from './kit.mjs';

// ── fixtures for every size: each pair once, nobody twice in one round
for (let n = 2; n <= 32; n++) {
  const rounds = roundRobin(Array.from({ length: n }, (_, i) => i + 1)), all = rounds.flat().map((p) => [...p].sort((a, b) => a - b).join('-'));
  ok(all.length === n * (n - 1) / 2 && new Set(all).size === all.length && rounds.every((r) => new Set(r.flat()).size === r.length * 2), `round robin of ${n}`);
}
ok(balls('14.3') === 87 && balls('20') === 120 && balls('3.6') === null && balls('') === null && overs(87) === '14.3', 'overs and balls');
ok(timeOf('2027-01-10T08:00', 4, 3, 90) === '2027-01-11T04:00:00.000Z', 'second match of the second day, 9:30 in India');

const code = await rpc(ORG, 'create_tournament', { p_name: 'Winter Cup' }), t = (fn, args = {}, uid = ORG) => rpc(uid, fn, { p_code: code, ...args });
const state = (uid = ORG) => t('tournament_state', {}, uid);

// ── only the owner, and a draft is hidden
ok(await state(null) === null && await state(OTHER) === null && await t('tournament_pics', {}, null) === null, 'a draft is private');
for (const [fn, args] of Object.entries({ save_tournament: { p: { name: 'Hacked' } }, delete_tournament: {}, save_side: { p_side: null, p_name: 'xx', p_captain: 'xx' }, remove_side: { p_side: 1 }, import_auction: { p_auction: 'x' }, add_members: { p_side: 1, p_members: [] },
  remove_member: { p_member: 1 }, set_tournament_picture: { p_kind: 'tournament', p_id: 0, p_pic: null }, add_matches: { p_matches: [] }, remove_match: { p_match: 1 }, save_match: { p_match: 1, p: {} } })) {
  await no(t(fn, args, OTHER), 'not yours'); await no(t(fn, args, null), 'permission denied');
}
for (const tb of ['tournaments', 'sides', 'members', 'matches']) await no(db.transaction(async (tx) => { await tx.exec('set local role authenticated'); await tx.query(`select * from ${tb}`); }), 'permission denied');
for (const f of ['own_t', 'standings', 'stage_no']) ok(!(await db.query(`select has_function_privilege('authenticated', oid, 'execute') h from pg_proc where proname = '${f}'`)).rows[0].h, f + ' is internal');
await t('save_tournament', { p: { status: 'upcoming', owner_id: OTHER, code: 'x', starts_on: '2027-01-10', ends_on: '2027-01-12' } });
ok((await state(null)).tournament.status === 'upcoming' && !JSON.stringify(await state(null)).includes(ORG), 'published, owner not shown and not changed');
await no(t('save_tournament', { p: { ends_on: '2027-01-01' } }), 'tournament_dates');

// ── teams
for (const n of ['Reds', 'Blues', 'Greens', 'Golds']) await t('save_side', { p_side: null, p_name: n, p_captain: '' });
await no(t('save_side', { p_side: null, p_name: ' reds ', p_captain: '' }), 'sides_name');
const [R, B, G, O] = (await state()).sides.map((s) => s.id);
await t('save_side', { p_side: O, p_name: 'Golden', p_captain: 'Asha' });
ok(await t('add_members', { p_side: R, p_members: [{ name: 'Amit' }, { name: 'amit ' }, { name: 'Ravi', role: 'Bowler' }] }) === 2, 'same name is skipped');
await no(t('add_members', { p_side: R, p_members: Array.from({ length: 24 }, (_, i) => ({ name: 'Player ' + i })) }), 'At most 25');
await t('save_tournament', { p: { groups: 2 } });
ok((await state()).sides.map((s) => s.grp).join('') === 'AABB', 'teams are shared between two groups');
await no(t('save_side', { p_side: R, p_name: 'Reds', p_captain: '', p_grp: 'C' }), 'does not have that group');
await t('save_tournament', { p: { groups: 1 } });

// ── league, with a table worked out by hand
const other = await rpc(OTHER, 'create_tournament', { p_name: 'Other cup' }), theirs = await rpc(OTHER, 'save_side', { p_code: other, p_side: null, p_name: 'Theirs', p_captain: '' });
await no(t('add_matches', { p_matches: [{ side1: R, side2: theirs }] }), 'No such team');
await no(t('add_matches', { p_matches: [{ side1: R, side2: R }] }), 'two_sides');
const make = async () => t('add_matches', { p_matches: groupMatches((await state()).sides).map(([side1, side2]) => ({ side1, side2 })), p_replace: true });
await make(); await make();
ok((await state()).matches.length === 6, 'making fixtures twice does not double them');
await no(t('save_tournament', { p: { overs: 10 } }), 'locked');
await no(t('remove_side', { p_side: R }), 'has matches');
const M = async (a, b) => (await state()).matches.findLast((m) => (m.side1 === a && m.side2 === b) || (m.side1 === b && m.side2 === a));
// a's score first; [runs, wickets, balls]
const play = async (a, b, x, y, more = {}) => { const m = await M(a, b), [p, q] = m.side1 === a ? [x, y] : [y, x];
  await t('save_match', { p_match: m.id, p: { status: 'done', bat_first: a, r1: p[0], w1: p[1], b1: p[2], r2: q[0], w2: q[1], b2: q[2], ...more } }); return M(a, b); };
const name = (id) => ({ [R]: 'Reds', [B]: 'Blues', [G]: 'Greens', [O]: 'Golden' })[id];
ok(result(await play(R, B, [160, 6, 120], [140, 10, 108]), name, 10) === 'Reds won by 20 runs', 'won by runs');
ok((await state()).table.find((r) => r.id === R).nrr === 1, 'all out counts as 20 overs: 8.0 - 7.0');
await no(make(), 'already started');
await no(play(G, O, [100, 11, 120], [90, 3, 120]), 'at most 10 wickets');
await no(play(G, O, [100, 1, 121], [90, 3, 120]), 'at most 20 overs');
await no(t('save_match', { p_match: (await M(G, O)).id, p: { status: 'done', r1: 5 } }), 'Enter runs');
ok(result(await play(G, O, [100, 8, 120], [101, 4, 90]), name, 10) === 'Golden won by 6 wickets', 'won by wickets');
ok(result(await play(R, G, [120, 5, 120], [120, 7, 120]), name, 10) === 'Match tied', 'tie');
let s = await state();
ok(s.table.map((r) => name(r.id)).join() === 'Reds,Golden,Greens,Blues' && s.table.map((r) => r.pts).join() === '3,2,1,0', 'points order: ' + s.table.map((r) => name(r.id) + r.pts));
const go = s.table[1], gr = s.table[2];
ok(go.nrr === 1.733 && gr.nrr === -0.814, `net run rate ${go.nrr} ${gr.nrr}`);   // by hand: 101/15 - 100/20, and 220/40 - 221/35
let failed = false; try { nextRound(1, s.table, s.matches, []); } catch { failed = true; } ok(failed, 'no semi-final before the league is over');
await play(B, O, [90, 10, 60], [91, 0, 60]); await play(R, O, [150, 4, 120], [120, 9, 120]);
await t('save_match', { p_match: (await M(B, G)).id, p: { status: 'no_result' } });
s = await state();
ok(s.table.find((r) => r.id === B).pts === 1 && s.table.find((r) => r.id === B).played === 3, 'no result gives one point each');

// ── semi-finals and final
const add = async () => { const x = await state(), { stage, pairs } = nextRound(x.tournament.groups, x.table, x.matches, []); await t('add_matches', { p_matches: pairs.map(([side1, side2]) => ({ stage, side1, side2 })) }); return pairs; };
const top = s.table.map((r) => r.id), semis = await add();
ok(JSON.stringify(semis) === JSON.stringify([[top[0], top[3]], [top[1], top[2]]]), '1 v 4 and 2 v 3');
const league = s.matches.find((m) => m.stage === 'group');
await no(t('save_match', { p_match: league.id, p: { r1: 1 } }), 'next round is already made');
await t('save_match', { p_match: league.id, p: { best: 'Amit' } });
await no(play(...semis[0], [100, 5, 120], [100, 6, 120]), 'scores are level');
await play(...semis[0], [100, 5, 120], [100, 6, 120], { winner: semis[0][1] });
await play(...semis[1], [100, 5, 120], [80, 6, 120]);
ok(JSON.stringify(await add()) === JSON.stringify([[semis[0][1], semis[1][0]]]), 'winners meet in the final');
await no(t('remove_match', { p_match: league.id }), 'not started');

// ── shapes: four groups, knockout only
const rows = 'ABCD'.split('').flatMap((grp, g) => [1, 2, 3].map((p) => ({ id: g * 10 + p, grp })));
ok(JSON.stringify(nextRound(4, rows, [{ id: 1, stage: 'group', status: 'done' }], [])) === JSON.stringify({ stage: 'quarter', pairs: [[1, 12], [21, 32], [11, 2], [31, 22]] }), 'four groups');
ok(nextRound(0, [], [], [5, 6, 7, 8]).stage === 'semi', 'knockout of four');

// ── teams from a finished auction of the same organiser
const a = await setup(2, 'A'.repeat(12));
await no(rpc(ORG, 'import_auction', { p_code: code, p_auction: a.code }), 'Finish this auction');
await no(rpc(OTHER, 'import_auction', { p_code: other, p_auction: a.code }), 'not yours');
await rpc(ORG, 'start_auction', { p_code: a.code, p_practice: false });
for (let i = 0; i < 60; i++) { try { await rpc(ORG, 'next_player', { p_code: a.code }); } catch { break; } await timeUp(); }
const cup = await rpc(ORG, 'create_tournament', { p_name: 'From auction' });
ok(await rpc(ORG, 'import_auction', { p_code: cup, p_auction: a.code }) === 2, 'two teams imported');
ok((await rpc(ORG, 'tournament_state', { p_code: cup })).sides.every((x) => x.members.length === 7 && x.members[0].role === 'Captain'), 'captain and six players each');
await no(rpc(ORG, 'import_auction', { p_code: cup, p_auction: a.code }), 'sides_name');

// ── limits and delete
for (let i = 0; i < 18; i++) await rpc(ORG, 'create_tournament', { p_name: 'More ' + i });
await no(rpc(ORG, 'create_tournament', { p_name: 'One more' }), 'At most 20');
await t('delete_tournament');
ok(await state() === null && (await db.query(`select count(*)::int n from matches`)).rows[0].n === 0, 'delete removes everything');
finish();
