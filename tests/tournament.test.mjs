// Tournaments: who may do what, fixtures, results, points table and knockout rounds, against the real SQL.
import { balls, groupMatches, nextRound, overs, result, roundRobin, timeOf } from '../src/lib/fixtures.ts';
import { newsText, reminderText, resultsText, scheduleText } from '../src/lib/share.ts';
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
  remove_member: { p_member: 1 }, set_tournament_picture: { p_kind: 'tournament', p_id: 0, p_pic: null }, add_matches: { p_matches: [] }, remove_match: { p_match: 1 }, save_match: { p_match: 1, p: {} }, set_lineup: { p_match: 1, p_members: [] }, add_helper: { p_name: 'xx', p_role: 'admin' }, tournament_helpers: {}, remove_helper: { p_helper: 1 }, add_news: { p_side: null, p_body: 'Hello' }, remove_news: { p_news: 1 } })) {
  await no(t(fn, args, OTHER), 'not yours'); await no(t(fn, args, null), 'permission denied');
}
for (const tb of ['tournaments', 'sides', 'members', 'matches', 'lineups', 'changes', 'helpers', 'news']) await no(db.transaction(async (tx) => { await tx.exec('set local role authenticated'); await tx.query(`select * from ${tb}`); }), 'permission denied');
for (const f of ['own_t', 'my_role', 'standings', 'stage_no']) ok(!(await db.query(`select has_function_privilege('authenticated', oid, 'execute') h from pg_proc where proname = '${f}'`)).rows[0].h, f + ' is internal');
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

// ── toss, playing XI and the history of a result
const H = '00000000-0000-0000-0000-000000000003', S = '00000000-0000-0000-0000-000000000004', X = '00000000-0000-0000-0000-000000000005';
await db.exec(`insert into auth.users values ('${H}'), ('${S}'), ('${X}')`);
const fin = (await state()).matches.find((m) => m.stage === 'final'), look = async () => (await state(null)).matches.find((m) => m.id === fin.id);
await t('add_members', { p_side: fin.side1, p_members: Array.from({ length: 12 }, (_, i) => ({ name: 'Squad ' + i })) });
const squad = (await state()).sides.find((x) => x.id === fin.side1).members.map((m) => m.id), stranger = (await state()).sides.find((x) => ![fin.side1, fin.side2].includes(x.id));
await t('add_members', { p_side: stranger.id, p_members: [{ name: 'Stranger' }] });
await no(t('set_lineup', { p_match: fin.id, p_members: squad.slice(0, 12) }), 'At most 11');
await no(t('set_lineup', { p_match: fin.id, p_members: [(await state()).sides.find((x) => x.id === stranger.id).members.at(-1).id] }), 'not in these two teams');
await t('set_lineup', { p_match: fin.id, p_members: squad.slice(0, 11) }); await t('set_lineup', { p_match: fin.id, p_members: squad.slice(1, 12) });
ok((await look()).players.length === 11, 'a new list replaces the old one');
await no(t('save_match', { p_match: fin.id, p: { toss_winner: stranger.id } }), 'No such team');

// ── announcements and WhatsApp texts
await no(t('add_news', { p_side: theirs, p_body: 'Hello' }), 'No such team');
await no(t('add_news', { p_side: null, p_body: 'x'.repeat(501) }), 'news_body');
await t('add_news', { p_side: R, p_body: ' Bring your caps ' }); await t('add_news', { p_side: null, p_body: 'Tea at 4' });
ok((await state(null)).news.map((x) => x.body).join() === 'Tea at 4,Bring your caps', 'newest first');
const move = (p) => t('save_match', { p_match: fin.id, p }), said = async () => (await state(null)).news[0].body;
await move({ at: '2027-01-11T17:00:00+05:30' }); ok(await said() === 'Tea at 4', 'the first time is not a change');
await move({ note: 'x' }); ok(await said() === 'Tea at 4', 'a note is not a change');
await move({ at: '2027-01-12T09:05:00+05:30', venue: 'Ground 2' });
ok(await said() === `Match changed: ${name(fin.side1)} v ${name(fin.side2)} is now on Tuesday 12 January, 9:05 am, Ground 2`, 'a new time is announced: ' + await said());
const d = await state(), final = d.matches.find((m) => m.id === fin.id), L = 'https://x.in/t';
ok(scheduleText(d, L) === `*Winter Cup: matches*\n\n*Tuesday, 12 January*\n9:05 am - ${name(fin.side1)} v ${name(fin.side2)} (Final), Ground 2\n\n${L}`, 'schedule: ' + scheduleText(d, L));
ok(reminderText(d, final, L).includes('Tuesday, 12 January, 9:05 am\nGround 2') && newsText(d, d.news.at(-1), L).startsWith('*Winter Cup, for Reds*\nBring your caps'), 'reminder and team news');
ok(resultsText(d, L).includes('Reds v Blues') && resultsText(d, L).includes('*Reds won by 20 runs*') && /\*Points table\*\n1\. \w+: \d+ points/.test(resultsText(d, L)) && !/null|undefined|NaN/.test(resultsText(d, L) + scheduleText(d, L)), 'results text');
await t('remove_news', { p_news: d.news[0].id }); ok(await said() === 'Tea at 4', 'announcement removed');

// ── helpers: a link works once, a scorer scores, a co-organiser plans, only the owner deletes and invites
await t('add_helper', { p_name: 'Co', p_role: 'admin' }); await t('add_helper', { p_name: 'Scorer', p_role: 'scorer' });
await no(t('add_helper', { p_name: 'Boss', p_role: 'owner' }), 'role_check');
const [hl, sl] = await t('tournament_helpers');
await no(rpc(null, 'join_tournament', { p_token: hl.token }), 'permission denied');
await no(rpc(ORG, 'join_tournament', { p_token: hl.token }), 'You own');
ok(await rpc(H, 'join_tournament', { p_token: hl.token }) === code && await rpc(H, 'join_tournament', { p_token: hl.token }) === code && await rpc(S, 'join_tournament', { p_token: sl.token }) === code, 'helpers join, the same person may open the link again');
await no(rpc(X, 'join_tournament', { p_token: hl.token }), 'already used');
await no(rpc(H, 'join_tournament', { p_token: '00000000-0000-0000-0000-000000000009' }), 'already used');
ok((await t('tournament_helpers')).every((h) => h.joined && h.token === null), 'a used link is not shown again');
ok((await rpc(S, 'my_tournaments')).length === 1 && (await state(S)).role === 'scorer' && (await state(H)).role === 'admin' && (await state()).role === 'owner' && (await state(null)).role === null, 'roles');
await t('save_tournament', { p: { status: 'draft' } });
ok((await state(H))?.role === 'admin' && await rpc(H, 'tournament_pics', { p_code: code }) !== null && await state(X) === null && await state(null) === null, 'helpers see a draft, others do not');
await t('save_tournament', { p: { status: 'live' } });
await db.exec(`insert into auctions (owner_id, name) select '${X}', 'Many ' || i from generate_series(1, 50) i`);
await no(rpc(X, 'create_auction', { p_name: 'One more' }), 'At most 50');
const sc = (p) => t('save_match', { p_match: fin.id, p }, S);
await sc({ status: 'live', toss_winner: fin.side1, bat_first: fin.side1, venue: 'Hacked', r1: 50, w1: 2, b1: 30 });
ok((await look()).r1 === 50 && (await look()).venue !== 'Hacked' && (await look()).changes.length === 0, 'scorer changes the score, not the ground; live totals are not history');
await sc({ status: 'done', r1: 90, w1: 2, b1: 120, r2: 80, w2: 10, b2: 100 }); await t('save_match', { p_match: fin.id, p: { r2: 85 } }); await t('save_match', { p_match: fin.id, p: { note: 'Good game' } });
ok((await look()).changes.map((x) => x.by + x.now.r2).join() === 'scorer80,owner85' && !JSON.stringify(await state(null)).includes(S), 'result and correction are in the history, without user ids');
await no(t('remove_member', { p_member: squad[3] }), 'already played');
for (const [fn, args] of [['save_tournament', { p: { name: 'Scorer was here' } }], ['add_news', { p_side: null, p_body: 'Hello' }], ['remove_match', { p_match: fin.id }], ['save_side', { p_side: null, p_name: 'New', p_captain: '' }], ['add_matches', { p_matches: [] }]]) await no(t(fn, args, S), 'Only the organiser');
await t('save_tournament', { p: { about: 'By the co-organiser' } }, H);
for (const [fn, args] of [['delete_tournament', {}], ['add_helper', { p_name: 'More', p_role: 'admin' }], ['tournament_helpers', {}], ['remove_helper', { p_helper: hl.id }]]) await no(t(fn, args, H), 'Only the owner');
await t('remove_helper', { p_helper: sl.id }); await no(sc({ note: 'still here' }), 'not yours');
await t('add_helper', { p_name: 'Late', p_role: 'scorer' }); await db.exec(`update helpers set created_at = now() - interval '8 days' where name = 'Late'`);
await no(rpc(X, 'join_tournament', { p_token: (await t('tournament_helpers')).at(-1).token }), 'older than 7 days');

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
