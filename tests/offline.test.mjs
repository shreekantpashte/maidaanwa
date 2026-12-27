// Scoring without internet: the line is cut before and after every step, and the database must still end with exactly the balls of the phone.
import { Conflict, content, fresh, newBall, sendAll, settle, view, waiting } from '../src/lib/offline.ts';
import { crease, innings, over } from '../src/lib/scoring.ts';
import { finish, no, ok, ORG, OTHER, rpc } from './kit.mjs';
let seed = 7; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
const make = async () => {
  const code = await rpc(ORG, 'create_tournament', { p_name: 'No signal' }), t = (f, a = {}, u = ORG) => rpc(u, f, { p_code: code, ...a });
  await t('save_tournament', { p: { overs: 3, wickets: 4, status: 'live' } });
  const ids = []; for (const n of ['Reds', 'Blues']) { const s = await t('save_side', { p_side: null, p_name: n, p_captain: '' }); ids.push(s); await t('add_members', { p_side: s, p_members: [1, 2, 3, 4, 5, 6].map((i) => ({ name: `${n} ${i}` })) }); }
  await t('add_matches', { p_matches: [{ side1: ids[0], side2: ids[1] }] });
  const m = (await t('tournament_state')).matches[0].id, one = (f, a = {}, u) => t(f, { p_match: m, ...a }, u);
  return { t, one, ids, m, card: () => one('match_card') };
};
/** mode: 'on', 'off', or a number: every so many requests are lost, half of them after the database did the work. */
const line = (x) => { const l = { mode: 'on', calls: 0 }; l.api = async (f, a) => {
  l.calls++; const lose = l.mode === 'off' || (l.mode > 0 && rnd(l.mode) === 0), before = l.mode === 'off' || rnd(2) === 0;
  if (lose && before) throw new Error('No connection');
  let r; try { r = await x.one(f, a && JSON.parse(JSON.stringify(a))); } catch (e) { throw lose ? new Error('No connection') : Object.assign(e, { refused: true }); }
  if (lose) throw new Error('No connection'); return r; }; return l; };
const phone = async (x) => { const l = line(x); let s = fresh(await x.card()), saved; const keep = () => { saved = JSON.stringify(s); };
  return { l, get s() { return s; }, set s(v) { s = v; }, sync: () => sendAll(s, l.api, keep), reload: () => { keep(); s = JSON.parse(saved); }, push: (p) => { s.want = [...s.want, newBall(s, p)]; }, undo: () => { s.want = s.want.slice(0, -1); } }; };
const until = async (p, why) => { for (let i = 0; i < 400; i++) { try { await p.sync(); if (!waiting(p.s) && !p.s.doing) return; } catch (e) { if (e.message !== 'No connection') throw e; } if (rnd(4) === 0) p.reload(); } ok(false, 'never finished: ' + why); };
const same = async (p, x, why) => { const c = await x.card(); ok(JSON.stringify(c.balls.map(content)) === JSON.stringify(p.s.want.map(content)), why + `: ${c.balls.length} online, ${p.s.want.length} here`); return c; };
/** One possible ball by the state of this phone. false = the innings is over. */
const play = (p, n) => {
  const c = view(p.s), first = c.match.bat_first === c.sides[0].id ? 0 : 1, [bat, bowl] = n === 1 ? [c.sides[first], c.sides[1 - first]] : [c.sides[1 - first], c.sides[first]];
  if (over(c.balls, n, 3, 4)) return false;
  const at = crease(c.balls, n), i = innings(c.balls, n), used = i.batters.map((b) => b.id), next = bat.members.map((b) => b.id).filter((b) => !used.includes(b));
  const striker = at.striker ?? next.shift(), non_striker = at.non_striker ?? next.shift(), bowler = at.bowler ?? bowl.members[i.overs.length % 2].id;
  const k = rnd(10), p0 = { innings: n, striker, non_striker, bowler };
  p.push(k === 0 ? { ...p0, wicket: 'bowled', out_id: striker } : k === 1 ? { ...p0, kind: 'wide', extra: 1 } : k === 2 ? { ...p0, kind: 'nbbye', extra: 2 } : k === 3 ? { ...p0, wicket: 'runout', out_id: non_striker, bat: 1 } : { ...p0, bat: rnd(4) });
  return true;
};
const toss = (p, x) => { p.s.start = { players: p.s.card.sides.flatMap((d) => d.members.map((b) => b.id)), toss_winner: x.ids[1], bat_first: x.ids[1] }; };

// a whole match without internet, from the toss to the result, then sent on a good line
{ const x = await make(), p = await phone(x); p.l.mode = 'off'; toss(p, x); await no(p.sync(), 'No connection');
  ok(view(p.s).match.bat_first === x.ids[1] && view(p.s).players.length === 12, 'the toss is seen on the phone');
  while (play(p, 1)); p.undo(); while (play(p, 1)); while (play(p, 2)); p.reload();
  p.s.done = {}; ok(waiting(p.s) === p.s.want.length + 2 && view(p.s).match.status === 'live', 'all waits');
  ok((await x.card()).balls.length === 0, 'nothing online yet'); p.l.mode = 'on'; await p.sync(); const c = await same(p, x, 'whole match'), [a, b] = [innings(c.balls, 1), innings(c.balls, 2)];
  ok(c.match.status === 'done' && c.match.r2 === a.runs && c.match.r1 === b.runs && c.match.winner === (a.runs === b.runs ? null : a.runs > b.runs ? x.ids[1] : x.ids[0]) && !waiting(p.s) && p.s.want.every((y) => y.id > 0), 'result online'); }

// a bad line: every 2nd to 5th request is lost, with undo, pages that are closed and opened, and presses while a ball is on its way
for (let r = 0; r < 12; r++) { const x = await make(), p = await phone(x); p.l.mode = 2 + r % 4; toss(p, x);
  for (const n of [1, 2]) { let more = true; for (let k = 0; more || k < 5; k++) { more = play(p, n); const going = p.sync().catch((e) => { if (e.message !== 'No connection') throw e; }); if (rnd(4) === 0 && p.s.want.at(-1)?.innings === n) p.undo(); if (rnd(3) === 0) play(p, n); await going; if (rnd(6) === 0) p.reload(); } }
  while (play(p, 2)); p.s.done = {}; await until(p, 'round ' + r); const c = await same(p, x, 'bad line ' + r); ok(c.match.status === 'done', 'done ' + r); }

// another phone
{ const x = await make(), p = await phone(x), q = await phone(x); toss(p, x); play(p, 1); await p.sync(); await settle(q.s, q.l.api); ok(q.s.want.length === 1 && !waiting(q.s), 'the other phone reads it');
  play(q, 1); play(q, 1); await q.sync(); await settle(p.s, p.l.api); ok(p.s.want.length === 3, 'nothing waits: take the online score');
  p.l.mode = 'off'; play(p, 1); await no(p.sync(), 'No connection'); play(p, 1); play(q, 1); await q.sync(); p.l.mode = 'on'; const mine = p.s.want.map(content);
  let e; await p.sync().catch((y) => { e = y; }); ok(e instanceof Conflict || JSON.stringify((await x.card()).balls.map(content)) === JSON.stringify(mine), 'never overwrites by itself'); ok(e instanceof Conflict && e.card.balls.length === 4, 'the question');
  p.s.card = e.card; p.s.doing = null; await p.sync(); await same(p, x, 'the score of this phone wins'); }

// a no from the database stops the sending and loses nothing
{ const x = await make(), p = await phone(x); toss(p, x); play(p, 1); await p.sync(); const c = view(p.s), b = c.balls[0]; p.push({ ...b, striker: b.bowler }); play(p, 1);
  await no(p.sync(), 'not in the playing team'); ok(waiting(p.s) === 2 && (await x.card()).balls.length === 1, 'both still here'); p.undo(); p.undo(); play(p, 1); await p.sync(); await same(p, x, 'after the correction'); }
// signed out: match_card answers without a role
{ const x = await make(), p = await phone(x); toss(p, x); play(p, 1); await p.sync(); p.s.doing = { undo: 1 }; let e; await sendAll(p.s, (f, a) => x.one(f, a, OTHER), () => {}).catch((y) => { e = y; }); ok(e?.login && p.s.doing, 'asks to sign in, keeps everything'); }
finish();
