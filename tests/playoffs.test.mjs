// IPL-style playoffs, a super over in the league, and the organiser's warnings.
import { checks, leftOut } from '../src/lib/checks.ts';
import { isLevel, playoffs, result, STAGES } from '../src/lib/fixtures.ts';
import { finish, no, ok, ORG, rpc } from './kit.mjs';
const code = await rpc(ORG, 'create_tournament', { p_name: 'IPL Cup' }), t = (f, a = {}) => rpc(ORG, f, { p_code: code, ...a }), S = () => t('tournament_state'), ids = [];
for (const n of ['A1', 'B1', 'C1', 'D1', 'E1']) ids.push(await t('save_side', { p_side: null, p_name: n, p_captain: '' }));
await t('save_tournament', { p: { status: 'live' } });
const save = (id, p) => t('save_match', { p_match: id, p }), won = (id, first = true) => save(id, { status: 'done', r1: first ? 100 : 80, w1: 5, b1: 120, r2: first ? 80 : 100, w2: 5, b2: 120 });
const add = async () => { const s = await S(), list = playoffs(s.table, s.matches); await t('add_matches', { p_matches: list }); return list; }, stops = async (why) => { let e = ''; try { await add(); } catch (z) { e = z.message; } ok(e.includes(why), `${why} / got: ${e}`); }, of = async (stage) => (await S()).matches.find((m) => m.stage === stage);
await stops('Make the league fixtures'); await t('add_matches', { p_matches: ids.slice(1).map((x) => ({ side1: ids[0], side2: x })) }); await stops('every match first');
const L = (await S()).matches.map((m) => m.id), pts = async () => Object.fromEntries((await S()).table.map((r) => [r.id, [r.pts, r.won, r.tied, r.lost, r.nrr].join()]));

// a level league match: a tie, or a super-over winner
const level = { status: 'done', r1: 90, w1: 5, b1: 120, r2: 90, w2: 6, b2: 120 }, first = async () => (await S()).matches.find((m) => m.id === L[0]), says = async () => result(await first(), (x) => x === ids[0] ? 'A1' : 'B1', 10);
await save(L[0], level); ok(await says() === 'Match tied' && (await pts())[ids[0]] === '1,0,1,0,0', 'a tie as before'); ok(isLevel(await first()), 'level');
await save(L[0], { winner: ids[1] }); ok(await says() === 'Scores level. B1 won the super over' && (await pts())[ids[1]] === '2,1,0,0,0' && (await pts())[ids[0]] === '0,0,0,1,0', 'super over: win and loss, run rate 0: ' + JSON.stringify(await pts()));
await save(L[0], { note: 'Great match' }); ok((await first()).winner === ids[1], 'a note keeps the winner'); await save(L[0], { winner: null }); ok(await says() === 'Match tied', 'back to a tie');
await save(L[0], { winner: ids[2] }); ok((await first()).winner === null, 'only one of the two teams'); await save(L[0], { r1: 95 }); ok((await first()).winner === ids[0], 'runs decide'); await save(L[0], { r1: 90 }); ok(await says() === 'Match tied', 'an old winner by runs does not win the super over');
await save(L[0], { winner: ids[1] }); await save(L[0], { r1: 91, winner: ids[1] }); ok((await first()).winner === ids[0], 'a chosen winner never beats the runs');

// Qualifier 1 and Eliminator, Qualifier 2, final
for (const x of L.slice(1)) await won(x); const top = (await S()).table.map((r) => r.id);
ok(JSON.stringify(await add()) === JSON.stringify([{ stage: 'q1', side1: top[0], side2: top[1] }, { stage: 'elim', side1: top[2], side2: top[3] }]), '1 v 2 and 3 v 4'); await no(save(L[0], { r1: 200 }), 'next round is already made');
await stops('every match first'); const q1 = await of('q1'), el = await of('elim'); await won(q1.id, false); await stops('every match first'); await won(el.id);
ok(JSON.stringify(await add()) === JSON.stringify([{ stage: 'q2', side1: top[0], side2: top[2] }]), 'loser of Qualifier 1 v winner of the Eliminator');
for (const x of [q1.id, el.id]) { await no(save(x, { status: 'live' }), 'next round is already made'); await no(won(x, x === q1.id), 'next round is already made'); }
const q2 = await of('q2'); await t('remove_match', { p_match: q2.id }); await won(q1.id); await add(); ok((await of('q2')).side1 === top[1], 'after removing Qualifier 2 the result can be corrected');
await won((await of('q2')).id, false); ok(JSON.stringify(await add()) === JSON.stringify([{ stage: 'final', side1: top[0], side2: top[2] }]), 'final'); await no(save((await of('q2')).id, { status: 'live' }), 'next round is already made'); await stops('already in the list');
ok((await S()).matches.slice(-4).map((m) => STAGES[m.stage]).join() === 'Qualifier 1,Eliminator,Qualifier 2,Final', 'names and order'); await no(t('add_matches', { p_matches: [{ stage: 'q3', side1: top[0], side2: top[1] }] }), 'matches_stage_check');

// warnings
const side = (id, name, ...n) => ({ id, name, members: n.map((x) => ({ name: x })) }), two = [side(1, 'Reds', 'Amit Rao', 'Vijay'), side(2, 'Blues', 'Sunil')], g = (p) => ({ id: 1, side1: 1, side2: 2, status: 'scheduled', at: '2027-01-01T04:00:00Z', venue: 'Main ground', ...p });
ok(!checks(two, [g({}), g({ at: '2027-01-01T07:00:00Z' }), g({ venue: 'Other' }), g({ venue: null }), g({ venue: null }), g({ status: 'done' })]).length, 'a normal list has no warning');
ok(checks(two, [g({}), g({ at: '2027-01-01T04:00:00+00:00', venue: ' main  Ground' })])[0].includes('same ground'), 'same ground and time');
ok(checks([two[0], side(2, 'Blues', ' amit  rao')], [])[0].includes('in Reds and in Blues'), 'one player in two teams');
ok(checks(two, [], [{ name: 'Rohit', instead_of: 'Vijay' }])[0].includes('Reds still has the old name'), 'replaced in the auction'); ok(!checks([side(1, 'Reds', 'Vijay', 'Rohit')], [], [{ name: 'Rohit', instead_of: 'Vijay' }]).length && !checks(two, [], [{ name: 'Sunil' }]).length, 'already changed here');
ok(checks([side(1, 'R', ...'abcdefgh'), side(2, 'B', ...'abcdefgh')], []).length === 6, 'not an endless list');
const ball = [{ striker: 1, non_striker: 2, bowler: 11 }], men = [1, 2, 3, 11, 12].map((id) => ({ id, name: 'P' + id }));
ok(!leftOut(ball, [1, 2, 11], men).length && leftOut(ball, [1, 12], men).join() === 'P2,P11', 'asks only about players who batted or bowled');
finish();
