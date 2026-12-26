// After the event: totals of every player, the Excel file, who may read them and the 1-year limit.
import { batting, bowling, champion, fielding, sheets, totals } from '../src/lib/report.ts';
import { excelText } from '../src/lib/excel.ts';
import { xlsx } from '../src/lib/xlsx.ts';
import { db, finish, no, ok, ORG, OTHER, rpc } from './kit.mjs';
const code = await rpc(ORG, 'create_tournament', { p_name: 'Record Cup' }), t = (f, a = {}, u = ORG) => rpc(u, f, { p_code: code, ...a });
await t('save_tournament', { p: { overs: 2, wickets: 3 } });
const ids = []; for (const n of ['Reds', 'Blues', 'Greens']) { const s = await t('save_side', { p_side: null, p_name: n, p_captain: 'Cap ' + n }); ids.push(s); await t('add_members', { p_side: s, p_members: [1, 2, 3, 4].map((i) => ({ name: `${n} ${i}`, role: i === 1 ? '=1+1 <&"' : '' })) }); }
await t('add_matches', { p_matches: [{ side1: ids[0], side2: ids[1] }, { side1: ids[1], side2: ids[2] }] });
const s0 = await t('tournament_state'), [R, B] = s0.sides.map((s) => s.members.map((p) => p.id)), rec = (u = ORG) => t('event_records', {}, u);
await no(rec(null), 'permission denied'); await no(rec(OTHER), 'not yours'); await no(rpc(ORG, 'event_records', { p_code: 'nothing' }), 'not yours');
let r = await rec(); ok(r.open && r.until === null && JSON.stringify(r.balls) === '{}', 'nothing played yet: open');
const play = async (id) => {                      // Reds bat: 4 6 W(caught by B2) 1 0 0 | wide, 2, run out by B3; Blues: 1 0 0 0 0 0 and the end
  await t('set_lineup', { p_match: id, p_members: [...R, ...B] }); await t('save_match', { p_match: id, p: { status: 'live', bat_first: ids[0] } });
  let last = null; const ball = async (p) => { await t('score_ball', { p_match: id, p_after: last, p }); last = (await t('match_card', { p_match: id })).balls.at(-1).id; };
  const a = { innings: 1, striker: R[0], non_striker: R[1], bowler: B[0] }, b = { innings: 1, striker: R[2], non_striker: R[1], bowler: B[0] };
  await ball({ ...a, bat: 4 }); await ball({ ...a, bat: 6 }); await ball({ ...a, wicket: 'caught', out_id: R[0], fielder: B[1] }); await ball({ ...b, bat: 1 }); await ball({ ...b, striker: R[1], non_striker: R[2] }); await ball({ ...b, striker: R[1], non_striker: R[2] });
  const c = { innings: 1, striker: R[2], non_striker: R[1], bowler: B[3] }; await ball({ ...c, kind: 'wide', extra: 1 }); await ball({ ...c, bat: 2 }); await ball({ ...c, wicket: 'runout', out_id: R[1], fielder: B[2] }); await ball({ ...c, kind: 'end' });
  const d = { innings: 2, striker: B[0], non_striker: B[1], bowler: R[0] }; for (let i = 0; i < 6; i++) await ball(d); await ball({ ...d, bowler: R[1], kind: 'end' }); await t('save_match', { p_match: id, p: { status: 'done' } });
};
const [m1, m2] = s0.matches.map((m) => m.id), fin = async () => { await t('add_matches', { p_matches: [{ stage: 'final', side1: ids[0], side2: ids[1] }] }); return (await t('tournament_state')).matches.at(-1).id; };
await play(m1);
await t('save_match', { p_match: m2, p: { status: 'done', bat_first: ids[1], r1: 30, w1: 1, b1: 12, r2: 20, w2: 2, b2: 12 } });          // typed only
await play(await fin());
r = await rec(); const e = await t('tournament_state'), l = totals(e, r.balls), p = (n) => l.find((x) => x.name === n), same = (a, b, why) => ok(JSON.stringify(a) === JSON.stringify(b), why + JSON.stringify(a));
const f = (n, ...k) => k.map((x) => p(n)[x]);
same(f('Reds 1', 'matches', 'bats', 'runs', 'faced', 'fours', 'sixes', 'outs', 'high'), [2, 2, 20, 6, 2, 2, 2, 10], 'batter over two matches ');
same(f('Reds 3', 'runs', 'faced', 'outs'), [6, 6, 0], 'not out '); same(f('Reds 4', 'matches', 'bats'), [2, 0], 'did not bat ');
same(f('Blues 1', 'bowled', 'given', 'wickets', 'best'), [12, 22, 2, [1, 11]], 'bowler '); same(f('Blues 4', 'bowled', 'given', 'wickets'), [4, 6, 0], 'a run out is not the bowler’s wicket, a wide is not a ball '); same(f('Reds 1', 'maidens', 'given'), [2, 0], 'maidens ');
same(f('Blues 2', 'catches'), [2], 'catches '); same(f('Blues 3', 'runouts'), [2], 'run outs '); same(f('Greens 1', 'matches', 'runs'), [0, 0], 'typed matches do not count ');
ok(batting(l)[0].name === 'Reds 1' && bowling(l)[0].name === 'Blues 1' && fielding(l).length === 2 && champion(e) === 'Reds', 'order');
ok(batting(l).reduce((n, x) => n + x.runs, 0) + 2 === e.matches.filter((m) => m.balls).reduce((n, m) => n + m.r1 + m.r2, 0), 'runs of players and extras are the runs of the teams');
const book = sheets(e, r.balls), text = await excelText(xlsx(book)), rows = text.split('\n').map((x) => x.split('\t'));
ok(book.map((x) => x.name).join() === 'Players,Results,Points table,Teams,Event' && rows.length === 13 && rows[1][0] === 'Reds 1' && rows[1][5] === '20' && text.includes('=1+1 <&'), 'the Excel file can be read again: ' + rows[1]);
ok(book[1].rows.length === 4 && book[1].rows.some((x) => String(x[11]).includes('Blues won')), 'results');
if (process.argv[2]) (await import('fs')).writeFileSync(process.argv[2], Buffer.from(await xlsx(book).arrayBuffer()));

// one year after the last saved result
ok(r.open && Date.parse(r.until) > Date.now() + 364 * 864e5, 'open for a year');
await db.exec(`update changes set at = at - interval '366 days'`); ok((await rec()).open, 'a later ball counts'); await db.exec(`update balls set at = at - interval '366 days'`); r = await rec(); ok(!r.open && Object.keys(r.balls).length === 2, 'closed, still readable');
await t('add_helper', { p_name: 'Sam', p_role: 'scorer' }); const [h] = await rpc(ORG, 'tournament_helpers', { p_code: code }); await rpc(OTHER, 'join_tournament', { p_token: h.token }); await no(rec(OTHER), 'not yours'); await db.exec(`update helpers set role = 'admin'`); ok(!(await rec(OTHER)).open, 'a co-organiser may read it');
const a = await rpc(ORG, 'create_auction', { p_name: 'Old Auction' }), ar = (u = ORG) => rpc(u, 'event_records', { p_code: a }); ok((await ar()).until === null && (await ar()).balls === null, 'auction not finished'); await no(ar(OTHER), 'not yours');
await db.exec(`alter table auctions disable trigger user; update auctions set status = 'finished'; insert into log (auction_id, kind, at) select id, 'resume', now() - interval '2 years' from auctions`); ok(!(await ar()).open, 'auction download closed');
await db.exec(`insert into log (auction_id, kind) select id, 'resume' from auctions`); ok((await ar()).open, 'open after a correction');
finish();
