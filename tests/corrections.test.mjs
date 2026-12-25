// After the auction: late players, replacements, undoing a sale, names. And what a paid plan opens.
import { db, finish, no, ok, ORG, OTHER, rpc, setup, state, timeUp } from './kit.mjs';
const { code, teams, keys } = await setup(4, 'AAAAAAAABBBBBBBBCCCCCCCC');
const org = (fn, args = {}, uid = ORG) => rpc(uid, fn, { p_code: code, ...args }), log = async () => rpc(null, 'auction_log', { p_code: code });
const why = { p_reason: 'Joined late' }, late = (list, uid) => org('late_players', { p_players: list, ...why }, uid);
/** Runs until the auction is finished; the first `bids` players get one bid from the first team that can. */
async function run(bids = 99) {
  for (let n = 0; n < 80; n++) {
    await org('next_player'); const s = await state(code);
    if (s.auction.status === 'finished') return s;
    if (s.lot.status !== 'open') continue;
    const t = bids-- > 0 && s.teams.filter((x) => x.max >= s.lot.next).sort((a, b) => b.left - a.left)[0];
    if (t) await rpc(null, 'place_bid', { p_key: keys[t.id], p_lot: s.lot.id, p_amount: s.lot.next });
    await timeUp();
  }
  throw new Error('never finished');
}
const sizes = (s) => teams.map((t) => s.players.filter((p) => p.team_id === t).length).sort().join('');

// not before the real auction, only the owner, always with a reason
const all = { late_players: { p_players: [] }, cancel_sale: { p_player: 1 }, replace_player: { p_player: 1, p_name: 'xx', p_role: '' } };
for (const [fn, args] of Object.entries(all)) { await no(org(fn, { ...args, ...why }), 'has started'); await no(org(fn, { ...args, ...why }, OTHER), 'not yours'); await no(org(fn, { ...args, ...why }, null), 'permission denied'); }
await org('start_auction', { p_practice: false });
await no(org('late_players', { p_players: [], p_reason: ' ' }), 'Write the reason');
await org('next_player'); await no(late([{ name: 'Too Early', grp: 'A' }]), 'Finish the current player'); await timeUp();
let s = await run(); ok(sizes(s) === '6666', 'equal teams');
const paid = Object.fromEntries(s.players.map((p) => [p.id, p.price]));

// 3 late players for 4 teams: three teams get one more, nobody else changes
await no(late([{ name: 'player 1', grp: 'A' }]), 'players_name'); await no(late([{ name: 'New D', grp: 'D' }]), 'only 3 groups'); await no(late([]), 'at least one player');
await no(late(Array.from({ length: 37 }, (_, i) => ({ name: 'Extra ' + i, grp: 'C' }))), 'at most 15');
ok((await state(code)).auction.status === 'finished', 'a refused change leaves the auction finished');
ok(await late([{ name: 'Late One', grp: 'A' }, { name: 'Late Two', grp: 'B', role: 'Bowler' }, { name: 'Late Three', grp: 'C' }]) === 3, 'three added');
s = await state(code); ok(s.auction.status === 'live' && s.auction.places === 7, 'open again with 7 places');
s = await run(); ok(sizes(s) === '6777' && s.players.length === 27, 'one more in three teams: ' + sizes(s));
ok(Object.entries(paid).every(([id, x]) => s.players.find((p) => p.id === Number(id)).price === x) && s.teams.every((t) => t.left >= 0), 'old sales and money are the same');
await late([{ name: 'Late Four', grp: 'C' }]); s = await run(0); ok(sizes(s) === '7777', 'nobody bids: the draw fills the last place');
await late([{ name: 'Late Five', grp: 'A' }, { name: 'Late Six', grp: 'A' }, { name: 'Late Seven', grp: 'A' }, { name: 'Late Eight', grp: 'A' }, { name: 'Late Nine', grp: 'A' }]);
s = await run(2); ok(sizes(s) === '8889', 'a second time, more players than teams: ' + sizes(s));

// undo an older sale of a finished auction
const sold = s.players.find((p) => p.price > 0), before = s.teams.find((t) => t.id === sold.team_id).left;
await no(org('cancel_sale', { p_player: s.players.find((p) => p.price === 0).id, ...why }), 'Only a player who was sold');
await org('cancel_sale', { p_player: sold.id, p_reason: 'Wrong player' });
s = await state(code); ok(s.auction.status === 'live' && s.teams.find((t) => t.id === sold.team_id).left === before + sold.price && s.players.find((p) => p.id === sold.id).team_id === null, 'money back, player waits');
s = await run(); ok(sizes(s) === '8889' && s.players.every((p) => p.status === 'placed'), 'complete again');

// replacement: same team, group and price
const hurt = s.players.find((p) => p.price > 0 && p.team_id === teams[1]);
await no(org('replace_player', { p_player: hurt.id, p_name: 'late one', p_role: '', ...why }), 'players_name'); await no(org('replace_player', { p_player: 0, p_name: 'Nobody', p_role: '', ...why }), 'No such player');
await org('replace_player', { p_player: hurt.id, p_name: ' New Man ', p_role: 'Bowler', p_reason: 'Injured hand' });
const now = await state(code), man = now.players.find((p) => p.id === hurt.id);
ok(man.name === 'New Man' && man.instead_of === hurt.name && man.team_id === hurt.team_id && man.price === hurt.price && man.grp === hurt.grp && now.auction.status === 'finished', 'the replacement takes the place');

// names
await org('fix_name', { p_kind: 'team', p_id: teams[0], p_name: 'Reds', p_extra: 'Asha' }); await org('fix_name', { p_kind: 'player', p_id: hurt.id, p_name: 'Newman', p_extra: '' });
await no(org('fix_name', { p_kind: 'team', p_id: teams[1], p_name: 'reds', p_extra: 'Xy' }), 'teams_name'); await no(org('fix_name', { p_kind: 'team', p_id: 0, p_name: 'Any', p_extra: 'Xy' }), 'No such'); await no(org('fix_name', { p_kind: 'team', p_id: teams[0], p_name: 'Any', p_extra: 'Xy' }, OTHER), 'not yours');
const notes = (await log()).filter((e) => e.note).map((e) => e.kind + ': ' + e.note);
for (const n of ['late: Joined late', 'cancel: Wrong player', `replace: ${hurt.name} → New Man. Injured hand`, 'name: Team 1 (Captain 1) → Reds (Asha)']) ok(notes.includes(n), 'in the record: ' + n);
ok((await rpc(ORG, 'my_auctions')).length === 1 && !(await db.query(`select has_function_privilege('authenticated', oid, 'execute') h from pg_proc where proname in ('own_quiet','open_again','tournament_lock')`)).rows.some((r) => r.h), 'helpers are internal');

// ── paid: lock, help, guides
const A = '00000000-0000-0000-0000-000000000009'; let utr = 100000000000;
await db.exec(`insert into auth.users values ('${A}', 'boss'); insert into admins values ('${A}'); insert into storage.objects values ('guides', 'auction-guide.pdf'), ('guides', 'tournament-guide.pdf'), ('other', 'auction-guide.pdf');
  insert into help_topics values (1, 'auction', 'S', 'Q1', 'A1'), (2, 'tournament', 'S', 'Q2', 'A2')`);
const files = (uid) => db.transaction(async (tx) => { await tx.query(`select set_config('app.uid', $1, true)`, [uid]); await tx.exec('set local role authenticated'); return (await tx.query('select name from storage.objects')).rows.map((r) => r.name).join(); });
const see = async (uid) => { const h = await rpc(uid, 'help_list'); return `${h.topics.length} ${await files(uid)}`; };
const pay = async (service) => { await rpc(OTHER, 'place_order', { p_service: service, p_utr: String(++utr) }); const id = (await rpc(OTHER, 'my_plans')).orders[0].id; return (p_ok) => rpc(A, 'decide_order', { p_order: id, p_ok }); };
const cup = () => rpc(OTHER, 'create_tournament', { p_name: 'Some Cup' });
await rpc(A, 'save_payment', { p_upi: 'boss@upi', p_payee: 'Boss', p_contact: '99' });
await no(rpc(null, 'help_list'), 'permission denied'); await no(db.transaction(async (tx) => { await tx.exec('set local role authenticated'); await tx.query('select * from help_topics'); }), 'permission denied');
ok(await see(OTHER) === '0 ' && (await rpc(OTHER, 'help_list')).contact === null, 'nothing before payment'); await cup();
const one = await pay('auction'); ok(await see(OTHER) === '0 ', 'nothing while it is being checked'); await one(true);
ok(await see(OTHER) === '1 auction-guide.pdf', 'auction plan: auction help and guide only'); await no(cup(), 'Your plan is Auction only');
await (await pay('full'))(true); ok(await see(OTHER) === '2 auction-guide.pdf,tournament-guide.pdf', 'full plan: both'); await cup();
ok(await see(A) === '2 auction-guide.pdf,tournament-guide.pdf', 'the site owner sees all'); await rpc(A, 'create_tournament', { p_name: 'Own Cup' });
// an auction opened again does not need a second plan
await late([{ name: 'Last Man', grp: 'B' }]); ok((await state(code)).auction.status === 'live', 'no second payment');
finish();
