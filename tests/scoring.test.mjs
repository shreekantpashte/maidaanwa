// Ball by ball: the database and the scorecard must always give the same totals, and only the right people may score.
import { crease, freeHit, howOut, innings, over, short } from '../src/lib/scoring.ts';
import { db, finish, no, ok, ORG, OTHER, rpc } from './kit.mjs';
const make = async (fn = 'create_tournament', uid = ORG) => {
  const code = await rpc(uid, fn, { p_name: 'Score Cup' }), t = (f, a = {}, u = uid) => rpc(u, f, { p_code: code, ...a });
  await t('save_tournament', { p: { overs: 2, wickets: 3 } });
  const ids = []; for (const n of ['Reds', 'Blues']) { const s = await t('save_side', { p_side: null, p_name: n, p_captain: '' }); ids.push(s); await t('add_members', { p_side: s, p_members: [1, 2, 3, 4].map((i) => ({ name: `${n} ${i}` })) }); }
  await t('add_matches', { p_matches: [{ side1: ids[0], side2: ids[1] }] });
  const s = await t('tournament_state'); return { code, t, m: s.matches[0].id, R: s.sides[0].members.map((p) => p.id), B: s.sides[1].members.map((p) => p.id), ids };
};
const { t, m, R, B, ids, code } = await make(), card = (uid = ORG) => t('match_card', { p_match: m }, uid);
const last = async () => (await card()).balls.at(-1)?.id ?? null;
const ball = async (p, uid) => t('score_ball', { p_match: m, p_after: await last(), p: { innings: 1, striker: B[0], non_striker: B[1], bowler: R[0], ...p } }, uid);

// who may
ok(await card(null) === null, 'a draft is private'); await t('save_tournament', { p: { status: 'live' } });
for (const f of ['innings_total', 'sync_match', 'open_match', 'plan_locks']) ok(!(await db.query(`select has_function_privilege('authenticated', oid, 'execute') h from pg_proc where proname = '${f}'`)).rows[0].h, f + ' is internal');
await no(db.transaction(async (tx) => { await tx.exec('set local role authenticated'); await tx.query('select * from balls'); }), 'permission denied');
await no(ball({}), 'who bats first'); await t('save_match', { p_match: m, p: { toss_winner: ids[1], bat_first: ids[1] } });
await no(ball({}), 'not in the playing team'); await t('set_lineup', { p_match: m, p_members: [...R, ...B] });
for (const [fn, a] of [['score_ball', { p_after: null, p: {} }], ['undo_ball', { p_ball: 1 }], ['delete_balls', {}]]) { await no(t(fn, { p_match: m, ...a }, OTHER), 'not yours'); await no(t(fn, { p_match: m, ...a }, null), 'permission denied'); }

// impossible balls
await no(ball({ striker: R[1] }), 'not in the playing team'); await no(ball({ bowler: B[2] }), 'not in the playing team'); await no(ball({ non_striker: B[0] }), 'ball_batters');
for (const p of [{ extra: 1 }, { kind: 'wide', extra: 0 }, { kind: 'bye', extra: 1, bat: 2 }]) await no(ball(p), 'ball_runs');
for (const p of [{ wicket: 'bowled' }, { wicket: 'bowled', out_id: B[1] }, { wicket: 'caught', out_id: B[0], kind: 'noball', extra: 1 }, { wicket: 'bowled', out_id: B[0], bat: 4 }, { out_id: B[0] }]) await no(ball(p), 'ball_wicket');
await no(ball({ innings: 2, striker: R[0], non_striker: R[1], bowler: B[0] }), 'first innings first'); await no(ball({ bat: 9 }), 'balls_bat_check');

// innings 1: 1, 4, wide+1, no ball+2, leg bye, wicket, 0, 6 | run out ...
const next = async (p = {}) => { const c = await card(), n = p.innings ?? 1, at = crease(c.balls, n), [bat, bowl] = n === 1 ? [B, R] : [R, B], used = innings(c.balls, n).batters.map((x) => x.id), fresh = bat.find((x) => !used.includes(x)) ?? null, fill = at.striker === null ? { striker: fresh, non_striker: at.non_striker ?? bat[1] } : { striker: at.striker, non_striker: at.non_striker ?? fresh };
  const full = { ...fill, bowler: at.bowler ?? bowl[innings(c.balls, n).overs.length % 2], ...p }; if (full.out_id === 'S') full.out_id = full.striker; if (full.out_id === 'N') full.out_id = full.non_striker; await ball(full); return full; };
const same = async (why) => { const c = await card(), [a, b] = [innings(c.balls, 1), innings(c.balls, 2)], M = c.match; ok(M.r2 === a.runs && M.w2 === a.wickets && M.b2 === a.count && (M.r1 ?? 0) === b.runs && (M.w1 ?? 0) === b.wickets && (M.b1 ?? 0) === b.count && M.balls === c.balls.length, why + JSON.stringify([M.r1, M.w1, M.b1, M.r2, M.w2, M.b2])); return [a, b, c]; };
const seq = [{ bat: 1 }, { bat: 4 }, { kind: 'wide', extra: 2 }, { kind: 'noball', extra: 1, bat: 2 }, { kind: 'legbye', extra: 1 }, { wicket: 'caught', out_id: 'S', fielder: R[2] }, { bat: 0 }, { bat: 6 }], faced = [];
for (const p of seq) { faced.push((await next(p)).striker); await same('after each ball '); }
ok(faced.map((x) => B.indexOf(x)).join('') === '01100122', 'strike changes: ' + faced.map((x) => B.indexOf(x)).join(''));
let [a] = await same('over 1 '); ok(a.runs === 17 && a.wickets === 1 && a.count === 6 && JSON.stringify(a.extras) === '{"wide":2,"noball":1,"bye":0,"legbye":1}', 'over 1');
ok(a.overs.length === 1 && a.overs[0].map(short).join(' ') === '1 4 2wd 3nb 1lb W 0 6' && a.bowlers[0].runs === 16 && a.bowlers[0].wickets === 1, 'leg byes are not the bowler’s: ' + a.bowlers[0].runs);
const b2 = a.batters.find((x) => x.id === B[1]); ok(b2.runs === 4 && b2.balls === 2 && b2.fours === 1, 'a wide is not faced');
const name = (id) => ({ [R[0]]: 'R1', [R[2]]: 'R3' })[id]; ok(howOut(a.batters.find((x) => x.out), name) === 'c R3 b R1' && howOut(a.batters[0], name) === 'not out', 'how out');
const c1 = crease((await card()).balls, 1); ok(c1.bowler === null && c1.striker !== null, 'a new bowler after the over');

// double press, undo, typing over it
const p0 = { innings: 1, striker: c1.striker, non_striker: c1.non_striker, bowler: R[1], bat: 0 }, seen = await last();
await t('score_ball', { p_match: m, p_after: seen, p: p0 }); await no(t('score_ball', { p_match: m, p_after: seen, p: p0 }), 'score has changed'); await no(t('undo_ball', { p_match: m, p_ball: seen }), 'score has changed');
await t('undo_ball', { p_match: m, p_ball: await last() }); ok(await last() === seen, 'undo takes one ball away'); await same('after undo ');
await no(ball({ striker: a.fall[0].id, non_striker: B[2], bowler: R[1] }), 'already out');
await no(t('save_match', { p_match: m, p: { bat_first: ids[0] } }), 'cannot change'); await no(t('save_match', { p_match: m, p: { status: 'scheduled' } }), 'Delete that record');
await t('save_match', { p_match: m, p: { r2: 99, umpires: 'Some One' } }); await same('a typed score does not win ');
await next({ bat: 1, wicket: 'runout', out_id: 'N' }); [a] = await same('run out '); ok(a.runs === 18 && a.wickets === 2 && a.bowlers.find((x) => x.id === R[1]).wickets === 0, 'run out: runs count, not the bowler’s wicket');
await next({ kind: 'wide', extra: 1, wicket: 'stumped', out_id: 'S' }); [a] = await same('all out '); ok(over((await card()).balls, 1, 2, 3) === 'All out' && a.count === 7, 'all out'); await no(next(), 'innings is over');

// innings 2: target 20
for (const p of [{ bat: 6 }, { bat: 6 }, { bat: 6 }]) await next({ innings: 2, ...p }); await no(ball({ bowler: R[0] }), 'already out'); await no(next({}), 'second innings has started');
ok(over((await card()).balls, 2, 2, 3) === '', 'not yet'); await no(t('save_match', { p_match: m, p: { status: 'done', r1: 50 } }), 'Correct the balls');
await next({ innings: 2, kind: 'noball', extra: 1, bat: 4 }); ok(over((await card()).balls, 2, 2, 3) === 'Target reached', 'target'); await no(next({ innings: 2 }), 'innings is over');
await t('save_match', { p_match: m, p: { status: 'done' } }); const [, , end] = await same('finished '); ok(end.match.winner === ids[0] && (await t('tournament_state', {}, null)).table.find((x) => x.id === ids[0]).pts === 2, 'winner and table from the balls');
await no(ball({}), 'finished'); await no(t('undo_ball', { p_match: m, p_ball: await last() }), 'finished'); await no(t('delete_balls', { p_match: m }), 'finished');
await t('save_match', { p_match: m, p: { status: 'live' } }); await t('undo_ball', { p_match: m, p_ball: await last() }); ok((await card()).match.winner === null, 'open again');
ok(JSON.stringify(await card(null)).includes('Reds 1') && !JSON.stringify(await card(null)).includes(ORG), 'everyone can read the card');

// a scorer may score, but not delete the record
await t('add_helper', { p_name: 'Sam', p_role: 'scorer' }); const [h] = await rpc(ORG, 'tournament_helpers', { p_code: code }); await rpc(OTHER, 'join_tournament', { p_token: h.token });
await t('undo_ball', { p_match: m, p_ball: await last() }, OTHER); await no(t('delete_balls', { p_match: m }, OTHER), 'Only the organiser'); await t('delete_balls', { p_match: m });
ok((await card()).match.r1 === null && (await card()).match.balls === 0, 'empty again'); await t('save_match', { p_match: m, p: { r1: 5, w1: 0, b1: 6 } }); await no(ball({}), 'typed score'); await t('save_match', { p_match: m, p: { status: 'scheduled' } }); await ball({ bat: 2 });
await t('delete_tournament'); ok((await db.query('select count(*)::int c from balls')).rows[0].c === 0, 'the tournament can still be deleted');

// maiden, and the last batter alone
const mk = (x, i) => ({ id: i, innings: 1, striker: 1, non_striker: 2, bowler: 9, bat: 0, kind: '', extra: 0, wicket: null, out_id: null, fielder: null, ...x });
ok(innings(Array.from({ length: 6 }, (_, i) => mk(i ? {} : { kind: 'bye', extra: 2 }, i)), 1).bowlers[0].maidens === 1, 'byes do not spoil a maiden'); ok(innings(Array.from({ length: 7 }, (_, i) => mk(i ? {} : { kind: 'wide', extra: 1 }, i)), 1).bowlers[0].maidens === 0, 'a wide does');
const alone = crease([mk({ non_striker: null, bat: 1 }, 1)], 1); ok(alone.striker === null && alone.non_striker === 1, 'alone after one run');

// ── every rule: [what happened, team runs, batter runs, bowler runs, legal balls, who faces next (1 = the same batter)]
for (const [why, p, team, batter, bowler, legal, faces] of [
  ['dot', {}, 0, 0, 0, 1, 1], ['three', { bat: 3 }, 3, 3, 3, 1, 2], ['wide', { kind: 'wide', extra: 1 }, 1, 0, 1, 0, 1], ['wide and one run', { kind: 'wide', extra: 2 }, 2, 0, 2, 0, 2], ['wide to the boundary', { kind: 'wide', extra: 5 }, 5, 0, 5, 0, 1],
  ['no ball', { kind: 'noball', extra: 1 }, 1, 0, 1, 0, 1], ['no ball, one off the bat', { kind: 'noball', extra: 1, bat: 1 }, 2, 1, 2, 0, 2], ['no ball hit for six', { kind: 'noball', extra: 1, bat: 6 }, 7, 6, 7, 0, 1],
  ['no ball and one bye', { kind: 'nbbye', extra: 2 }, 2, 0, 1, 0, 2], ['no ball and two leg byes', { kind: 'nblegbye', extra: 3 }, 3, 0, 1, 0, 1], ['one bye', { kind: 'bye', extra: 1 }, 1, 0, 0, 1, 2], ['four leg byes', { kind: 'legbye', extra: 4 }, 4, 0, 0, 1, 1]]) {
  const l = [mk(p, 1)], i = innings(l, 1), c = crease(l, 1); ok(i.runs === team && i.batters[0].runs === batter && i.bowlers[0].runs === bowler && i.count === legal && c.striker === faces, why + JSON.stringify([i.runs, i.batters[0].runs, i.bowlers[0].runs, i.count, c.striker]));
}
const nb = [mk({ kind: 'nbbye', extra: 3 }, 1), mk({ kind: 'wide', extra: 1 }, 2)]; ok(freeHit(nb, 1) && !freeHit([...nb, mk({}, 3)], 1) && JSON.stringify(innings(nb, 1).extras) === '{"wide":1,"noball":1,"bye":2,"legbye":0}' && short(nb[0]) === 'nb+2b', 'free hit stays after a wide');
const six = Array.from({ length: 6 }, (_, i) => mk({}, i)), gone = [...six, mk({ striker: 2, non_striker: 1, kind: 'retire', wicket: 'hurt', out_id: 1 }, 7)], g = innings(gone, 1), gc = crease(gone, 1);
ok(g.wickets === 0 && g.count === 6 && g.overs.length === 1 && g.bowlers[0].maidens === 1 && gc.striker === 2 && gc.non_striker === null && gc.bowler === null && howOut(g.batters[0], String) === 'retired hurt', 'hurt between two overs: no wicket, no ball, a new bowler is still needed');
ok(howOut(innings([...gone, mk({ striker: 2, non_striker: 1 }, 8)], 1).batters[0], String) === 'not out', 'the hurt batter came back');
const ro = innings([mk({ kind: 'retire', wicket: 'retired', out_id: 1 }, 1)], 1); ok(ro.wickets === 1 && ro.count === 0 && ro.bowlers.length === 0 && ro.fall.length === 1, 'retired out is a wicket, but not of the bowler');
const c9 = innings([mk({ wicket: 'caught', out_id: 1, fielder: 77 }, 1)], 1).batters[0]; ok(howOut(c9, (x) => 'P' + x, (x) => x === 77) === 'c sub (P77) b P9', 'catch by a substitute');
ok(over([mk({}, 1)], 1, 5, 10, 0) === 'All out' && over([mk({ kind: 'end' }, 1)], 1, 5, 10) === 'Innings ended', 'nobody left, or ended by hand');
{ // the same in the database
  const x = await make(), one = (f, a = {}) => x.t(f, { p_match: x.m, ...a }), seen = async () => (await one('match_card')).balls.at(-1)?.id ?? null, b = async (p) => one('score_ball', { p_after: await seen(), p: { innings: 1, striker: x.R[0], non_striker: x.R[1], bowler: x.B[0], ...p } }), M = async () => (await one('match_card')).match;
  await one('save_match', { p: { bat_first: x.ids[0] } }); await one('set_lineup', { p_members: [x.R[0], x.R[1], x.R[2], ...x.B] });
  for (const p of [{ kind: 'nbbye', extra: 1 }, { kind: 'noball', extra: 2 }, { kind: 'retire', wicket: 'hurt', out_id: x.R[0], bat: 1 }]) await no(b(p), 'ball_runs'); for (const p of [{ kind: 'retire' }, { wicket: 'hurt', out_id: x.R[0] }, { kind: 'nbbye', extra: 2, wicket: 'stumped', out_id: x.R[0] }, { kind: 'end', wicket: 'runout', out_id: x.R[0] }]) await no(b(p), 'ball_wicket');
  await b({ kind: 'nblegbye', extra: 3 }); await b({ kind: 'retire', wicket: 'hurt', out_id: x.R[0] }); await no(b({ striker: x.R[3] }), 'not in the playing team'); ok((await M()).w1 === 0 && (await M()).b1 === 0 && (await M()).r1 === 3, 'no ball and hurt count no ball and no wicket');
  await b({ striker: x.R[2] }); await b({ striker: x.R[0], non_striker: x.R[2] }); await b({ kind: 'retire', wicket: 'retired', out_id: x.R[0] }); await no(b({}), 'already out'); ok((await M()).w1 === 1 && (await M()).b1 === 2, 'hurt may come back, retired out may not');
  await one('set_lineup', { p_members: [x.R[1], x.R[2], x.R[3], ...x.B] }); await b({ striker: x.R[3] });
  await one('set_break', { p_text: 'Rain' }); ok((await M()).pause === 'Rain', 'break'); await no(x.t('set_break', { p_match: x.m, p_text: 'x' }, OTHER), 'not yours'); await b({ striker: x.R[3], bat: 2 }); ok((await M()).pause === null, 'the next ball ends the break');
  await b({ kind: 'end' }); await no(b({ striker: x.R[3] }), 'innings is over'); await one('undo_ball', { p_ball: await seen() }); await b({ striker: x.R[3] }); await b({ kind: 'end' });
  await one('score_ball', { p_after: await seen(), p: { innings: 2, striker: x.B[0], non_striker: x.B[1], bowler: x.R[1], bat: 6 } }); ok((await M()).r2 === 6 && (await M()).r1 === 5, 'ended by hand, then the chase');
}

// ── the scorecard plan
const A = '00000000-0000-0000-0000-000000000009'; let utr = 700000000000; await db.exec(`insert into auth.users values ('${A}'); insert into admins values ('${A}'); insert into help_topics values (1,'auction','S','Q','A'),(2,'tournament','S','Q','A'),(3,'score','S','Q','A'); insert into storage.objects values ('guides','auction-guide.pdf'),('guides','tournament-guide.pdf'),('guides','score-guide.pdf')`);
await rpc(A, 'save_payment', { p_upi: 'boss@upi', p_payee: 'Boss', p_contact: '' });
const buy = async (s) => { await rpc(OTHER, 'place_order', { p_service: s, p_utr: String(++utr) }); await rpc(A, 'decide_order', { p_order: (await rpc(OTHER, 'my_plans')).orders[0].id, p_ok: true }); };
const files = () => db.transaction(async (tx) => { await tx.query(`select set_config('app.uid', $1, true)`, [OTHER]); await tx.exec('set local role authenticated'); return (await tx.query('select name from storage.objects')).rows.map((r) => r.name.split('-')[0]).join(); });
const book = await make('create_scorebook', OTHER), live = (x) => x.t('save_tournament', { p: { status: 'live' } }); await no(live(book), 'needs a plan'); const early = await make('create_tournament', OTHER);
await buy('score'); await live(book); await no(live(early), 'needs a plan');
await no(rpc(OTHER, 'create_tournament', { p_name: 'Big Cup' }), 'Full tournament plan'); await no(rpc(OTHER, 'create_auction', { p_name: 'Big Auction' }), 'Scorecard only'); await no(book.t('add_matches', { p_matches: [{ stage: 'final', side1: book.ids[0], side2: book.ids[1] }] }), 'Full tournament');
ok(await files() === 'score' && (await rpc(OTHER, 'help_list')).topics.map((x) => x.area).join() === 'score', 'own help and guide only');
const second = await rpc(OTHER, 'create_scorebook', { p_name: 'Second' }); await no(rpc(OTHER, 'save_tournament', { p_code: second, p: { status: 'live' } }), 'needs a plan');
await buy('auction'); await rpc(OTHER, 'create_auction', { p_name: 'My Auction' }); ok(JSON.stringify((await rpc(OTHER, 'my_plans')).can) === '{"score":0,"auction":1,"tournament":0}', JSON.stringify((await rpc(OTHER, 'my_plans')).can));
await buy('full'); await live(early); ok((await files()).split(',').length === 3, 'full opens all');
finish();
