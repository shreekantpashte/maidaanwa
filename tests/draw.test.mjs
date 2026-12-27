// Lucky draw: hidden cards, turns, equal teams, and nothing of the auction.
import { db, finish, no, ok, ORG, OTHER, rpc, setup, state } from './kit.mjs';
const org = (fn, code, a = {}) => rpc(ORG, fn, { p_code: code, ...a });
/** A draw that is ready to start: every captain accepted the new rules. */
async function ready(nTeams, groups) {
  const s = await setup(nTeams, groups, { bases: [100, 50, 20, 20] });
  await org('set_draw', s.code, { p_draw: true });
  ok((await state(s.code)).teams.every((t) => !t.ready), 'other rules must be accepted again');
  const { version } = (await state(s.code)).auction;
  for (const t of s.teams) s.keys[t] = await rpc(null, 'accept_rules', { p_token: s.links[t], p_version: version });
  return s;
}
const count = (l) => Math.max(...l) - Math.min(...l);
/** Plays to the end, each captain with an own key; checks after every card. */
async function play({ code, teams, keys }) {
  for (let s = await state(code); s.cards?.length; s = await state(code)) {
    const t = s.auction.draw_team, g = s.players.filter((p) => p.status === 'waiting').map((p) => p.grp).sort()[0];
    ok(s.cards.length === s.players.filter((p) => p.status === 'waiting' && p.grp === g).length, 'one card for each player of the group');
    await rpc(null, 'draw_card', { p_key: keys[t], p_card: s.cards[Math.floor(Math.random() * s.cards.length)] });
    const n = await state(code);
    ok(n.lot.status === 'drawn' && n.lot.team_id === t && n.players.find((p) => p.id === n.lot.player_id).grp === g, 'the player joins the team that chose, best group first');
    ok(count(teams.map((x) => n.players.filter((p) => p.team_id === x).length)) <= 1, 'sizes stay one apart');
  }
  return state(code);
}

// uneven groups and sizes: always equal or one apart, in size and in every group
for (const [n, groups] of [[4, 'AAAABBBBBBBBCCCCCCCCCCCC'], [4, 'A'.repeat(7) + 'B'.repeat(9) + 'C'.repeat(11)], [3, 'A' + 'B'.repeat(5) + 'C'.repeat(14)], [5, 'A'.repeat(6) + 'B'.repeat(6) + 'C'.repeat(7) + 'D'.repeat(12)]]) {
  const s = await ready(n, groups);
  await org('start_auction', s.code, { p_practice: false });
  const e = await play(s);
  ok(e.auction.status === 'finished' && e.players.every((p) => p.team_id && p.price === 0), 'finishes by itself, everybody has a team');
  for (const g of new Set(groups)) ok(count(s.teams.map((t) => e.players.filter((p) => p.team_id === t && p.grp === g).length)) <= 1, `${groups}: group ${g} is shared equally`);
}

{
  const s = await ready(2, 'AABBBBBBBBBB'), { code, teams, keys } = s;
  await no(rpc(null, 'draw_card', { p_key: keys[teams[0]], p_card: 1 }), 'not running');
  await no(rpc(OTHER, 'set_draw', { p_code: code, p_draw: false }), 'not yours');
  await no(rpc(null, 'set_draw', { p_code: code, p_draw: false }), 'permission denied');

  // practice, cleared, then the real one
  await org('start_auction', code, { p_practice: true });
  let n = await state(code); const turn = n.auction.draw_team, other = teams.find((t) => t !== turn);
  ok(!JSON.stringify(n.players).includes('card') && n.cards.join() === '1,2', 'nobody can see who is on a card: ' + JSON.stringify(n.cards));
  await no(rpc(null, 'draw_card', { p_key: keys[other], p_card: 1 }), 'not your turn');
  await no(rpc(null, 'draw_card', { p_key: keys[turn], p_card: 9 }), 'already open');
  await no(rpc(null, 'draw_card', { p_key: keys[turn], p_card: null }), 'Choose a card');
  await no(rpc(null, 'draw_card', { p_key: '00000000-0000-0000-0000-000000000009', p_card: 1 }), 'no longer');
  await no(org('set_draw', code, { p_draw: false }), 'locked');
  // the chosen number really decides
  const who = (await db.query(`select p.id from players p join auctions a on a.id = p.auction_id where a.code = $1 and grp = 'A' and card = 2`, [code])).rows[0].id;
  await rpc(null, 'draw_card', { p_key: keys[turn], p_card: 2 });
  n = await state(code); ok(n.lot.player_id === who && n.auction.draw_team === other && n.cards.join() === '1', 'card 2 was opened, then the other team');
  await no(org('cancel_lot', code, { p_lot: n.lot.id, p_reason: 'I want another one' }), 'Only a sale');      // nobody can try again
  await no(org('draw_for', code, { p_team: turn }), 'just opened a card');           // both pressed together: the other team keeps its choice
  ok((await state(code)).cards.join() === '1', 'no card was opened by the late press');
  await no(rpc(OTHER, 'draw_for', { p_code: code, p_team: other }), 'not yours'); await no(org('next_player', code), 'Refresh');
  await org('draw_for', code, { p_team: other });                    // the organiser for a captain without a phone
  const log = await rpc(null, 'auction_log', { p_code: code });
  ok(log.at(-1).by_organiser && log.at(-2).amount === 2 && !log.at(-2).by_organiser, 'the record shows the card and who opened it');
  await play(s); ok((await state(code)).auction.status === 'practice', 'practice waits to be cleared');
  await org('end_practice', code);
  n = await state(code); ok(!n.cards && n.players.every((p) => p.status === 'waiting'), 'cleared');
  await org('start_auction', code, { p_practice: false });
  // two players are not coming: one before, one as the last closed card
  n = await state(code); const gone = n.players.find((p) => p.grp === 'B'), had = n.auction.draw_team;
  await no(org('player_out', code, { p_player: gone.id, p_reason: '' }), 'reason'); await org('player_out', code, { p_player: gone.id, p_reason: 'Went home' });
  n = await state(code); ok(n.players.length === 11 && n.auction.draw_team === had && n.cards.length === 2, 'the card is out, the turn stays');
  await no(rpc(OTHER, 'player_out', { p_code: code, p_player: n.players[0].id, p_reason: 'No reason' }), 'not yours');
  while (n.players.filter((p) => p.status === 'waiting').length > 1) { await rpc(null, 'draw_card', { p_key: keys[n.auction.draw_team], p_card: n.cards[0] }); n = await state(code); }
  await no(org('player_out', code, { p_player: n.players.find((p) => p.team_id).id, p_reason: 'Went home' }), 'already open');
  await org('player_out', code, { p_player: n.players.find((p) => p.status === 'waiting').id, p_reason: 'Went home' });
  n = await play(s); ok(n.players.length === 10 && n.auction.places === 5 && (await rpc(null, 'auction_log', { p_code: code })).filter((e) => e.kind === 'out').length === 2, 'both are in the record'); ok(n.auction.status === 'finished', 'the real draw');

  // late player: only the new card, the smaller or equal team; then the teams go into a tournament
  await org('late_players', code, { p_players: [{ name: 'Late One', grp: 'A' }], p_reason: 'Came late' });
  n = await state(code); ok(n.auction.status === 'live' && n.cards.join() === '1' && n.auction.draw_team, 'opens again for one card');
  n = await play(s); ok(n.auction.status === 'finished' && n.players.length === 11, 'finished again');
  await org('late_players', code, { p_players: [{ name: 'Late Two', grp: 'B' }], p_reason: 'Came late' }); n = await state(code);
  await org('player_out', code, { p_player: n.players.find((p) => p.name === 'Late Two').id, p_reason: 'Left again' });
  ok((await rpc(null, 'auction_log', { p_code: code })).some((e) => e.kind === 'late' && e.note === 'Late Two. Reason: Came late'), 'the record keeps the late player');
  n = await state(code); ok(n.auction.status === 'finished', 'finished without that card');
  await org('replace_player', code, { p_player: n.players[0].id, p_name: 'New Name', p_role: '', p_reason: 'Injured' });
  const cup = await rpc(ORG, 'create_tournament', { p_name: 'Draw cup' }); ok(await org('import_auction', cup, { p_auction: code }) === 2, 'teams go into a tournament');
}

// no money needed for a draw; an auction stays an auction
{
  const s = await setup(2, 'A'.repeat(12), { purse: 100, max_bid: 100, reserve: 20, bases: [20] });
  await no(org('start_auction', s.code, { p_practice: true }), 'more money');
  await no(rpc(null, 'draw_card', { p_key: s.keys[s.teams[0]], p_card: 1 }), 'not a lucky draw'); await no(org('draw_for', s.code, { p_team: s.teams[0] }), 'not a lucky draw');
  await org('set_draw', s.code, { p_draw: true }); await org('start_auction', s.code, { p_practice: true });
  await no(rpc(null, 'place_bid', { p_key: s.keys[s.teams[0]], p_lot: 1, p_amount: 20 }), 'no longer');        // the old key ended with the old rules
}

// where the last extra player of the best group goes is chance, not the order of the list
{
  const first = new Set();
  for (let i = 0; i < 14 && first.size < 2; i++) { const s = await setup(2, 'A' + 'B'.repeat(11)); await org('set_draw', s.code, { p_draw: true }); await org('start_auction', s.code, { p_practice: true }); first.add(s.teams.indexOf((await state(s.code)).auction.draw_team)); }
  ok(first.size === 2, 'the first turn is by chance');
}

// the demo has the same limit
{
  const { code } = await rpc(OTHER, 'start_demo', { p_kind: 'auction' }), o = (fn, a = {}) => rpc(OTHER, fn, { p_code: code, ...a });
  await o('set_draw', { p_draw: true }); for (const i of [1, 2]) await o('add_team', { p_name: 'Team ' + i, p_captain: 'Captain ' + i });
  await o('add_players', { p_players: Array.from({ length: 12 }, (_, i) => ({ name: 'Player ' + i, grp: 'A' })) }); await o('start_auction', { p_practice: true });
  for (let i = 0; i < 6; i++) await o('draw_for', { p_team: (await state(code)).auction.draw_team }); await no(o('draw_for', { p_team: (await state(code)).auction.draw_team }), 'free demo ends');
}
finish();
