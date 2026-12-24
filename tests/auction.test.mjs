// Auction rules, run against the real schema. node tests/auction.test.mjs
import { makeDb } from './db.mjs';
const { db, rpc } = await makeDb();
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };
const no = async (p, msg) => { try { await p; ok(false, 'should fail: ' + msg); } catch (e) { ok(e.message.includes(msg), `${msg} / got: ${e.message}`); } };
const ORG = '00000000-0000-0000-0000-000000000001', OTHER = '00000000-0000-0000-0000-000000000002';
await db.exec(`insert into auth.users values ('${ORG}'), ('${OTHER}')`);
const state = (code) => rpc(null, 'auction_state', { p_code: code });
const timeUp = () => db.exec(`update lots set ends_at = clock_timestamp() - interval '1 second' where status = 'open'`);

async function setup(nTeams, groups, rules) {
  const code = await rpc(ORG, 'create_auction', { p_name: 'Test auction' });
  if (rules) await rpc(ORG, 'save_rules', { p_code: code, p: rules });
  for (let i = 1; i <= nTeams; i++) await rpc(ORG, 'add_team', { p_code: code, p_name: `Team ${i}`, p_captain: `Captain ${i}` });
  await rpc(ORG, 'add_players', { p_code: code, p_players: [...groups].map((grp, i) => ({ name: `Player ${i + 1}`, grp, role: 'Batter' })) });
  const links = await rpc(ORG, 'team_links', { p_code: code });
  const teams = Object.keys(links).map(Number).sort((a, b) => a - b), keys = {};
  for (const t of teams) keys[t] = await rpc(null, 'accept_rules', { p_token: links[t] });
  return { code, teams, keys, links };
}

// ── browsers cannot touch tables, internal functions, or someone else's auction
for (const role of ['anon', 'authenticated']) {
  for (const t of ['auctions', 'teams', 'players', 'lots', 'log']) await no(db.transaction(async (tx) => { await tx.exec(`set local role ${role}`); await tx.query(`select * from ${t}`); }), 'permission denied');
}
await no(rpc(null, 'create_auction', { p_name: 'Hack' }), 'permission denied');
const granted = (await db.query(`select string_agg(proname, ',' order by proname) f from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute')`)).rows[0].f;
ok(granted === 'accept_rules,auction_log,auction_pics,auction_state,key_works,place_bid,settle,team_invite', 'anon may call only: ' + granted);
for (const f of ['do_bid', 'close_lot', 'own', 'own_setup', 'team_max']) ok(!(await db.query(`select has_function_privilege('authenticated', oid, 'execute') h from pg_proc where proname = '${f}'`)).rows[0].h, f + ' is internal');

// ── setup, links and start checks
{
  const { code, teams, keys, links } = await setup(4, 'A'.repeat(8) + 'B'.repeat(10) + 'C'.repeat(10));
  const [t1, t2, t3] = teams;
  await no(rpc(OTHER, 'next_player', { p_code: code }), 'not yours');
  await no(rpc(null, 'accept_rules', { p_token: links[t1] }), 'already used');
  ok(!JSON.stringify(await state(code)).includes(keys[t1]) && !JSON.stringify(await rpc(ORG, 'team_links', { p_code: code })).includes(keys[t1]), 'bidding key is never shown');
  ok(await rpc(ORG, 'add_players', { p_code: code, p_players: [{ name: ' player 1 ', grp: 'A' }] }) === 0, 'same name is skipped');
  await no(rpc(ORG, 'add_players', { p_code: code, p_players: [{ name: 'Bad group', grp: 'Z' }] }), 'players_grp_check');
  await no(rpc(ORG, 'save_rules', { p_code: code, p: { max_bid: 200 } }), 'max_bid_range');
  await no(rpc(ORG, 'save_rules', { p_code: code, p: { purse: 101 } }), 'purse_check');
  await no(rpc(null, 'place_bid', { p_key: keys[t1], p_lot: 1, p_amount: 10 }), 'not running');

  // pictures: owner only, real images only, and never inside the state that every phone asks for again and again
  const PIC = 'data:image/jpeg;base64,/9j/4AAQ', set = (uid, pic, kind = 'team', id = t1) => rpc(uid, 'set_picture', { p_code: code, p_kind: kind, p_id: id, p_pic: pic });
  await set(ORG, PIC);
  await set(ORG, PIC, 'player', (await state(code)).players[0].id);
  await no(set(OTHER, PIC), 'not yours');
  await no(set(null, PIC), 'permission denied');
  await no(set(ORG, 'data:image/jpeg;base64,x" onerror="alert(1)'), 'picture_check');
  await no(set(ORG, 'data:image/svg+xml;base64,AAAA'), 'picture_check');
  await no(set(ORG, 'data:image/jpeg;base64,' + 'A'.repeat(40000)), 'picture_check');
  await no(set(ORG, PIC, 'team', 999999), 'No such');
  const pics = await rpc(null, 'auction_pics', { p_code: code });
  ok(pics.teams[t1] === PIC && Object.keys(pics.players).length === 1, 'pictures are served');
  ok((await state(code)).auction.pics === 2 && !JSON.stringify(await state(code)).includes('base64'), 'state has only the picture count');

  // changed rules must be accepted again; a new name alone does not matter
  await rpc(ORG, 'save_rules', { p_code: code, p: { name: 'KYS Season 2' } });
  ok((await state(code)).teams.every((t) => t.ready), 'rename keeps acceptance');
  const extra = await setup(2, 'AB');
  await rpc(ORG, 'save_rules', { p_code: extra.code, p: { timer: 20 } });
  await no(rpc(ORG, 'start_auction', { p_code: extra.code, p_practice: false }), 'accept the rules');
  await rpc(ORG, 'save_rules', { p_code: extra.code, p: { purse: 10, max_bid: 10, reserve: 5, base_c: 5 } });
  await rpc(ORG, 'add_players', { p_code: extra.code, p_players: [1, 2, 3, 4].map((i) => ({ name: 'Extra ' + i, grp: 'C' })) });
  await no(rpc(ORG, 'start_auction', { p_code: extra.code, p_practice: true }), 'more money');

  // ── practice, then the real one
  await rpc(ORG, 'start_auction', { p_code: code, p_practice: true });
  await rpc(ORG, 'next_player', { p_code: code });
  await no(rpc(ORG, 'add_team', { p_code: code, p_name: 'Late', p_captain: 'Late' }), 'locked');
  await rpc(ORG, 'end_practice', { p_code: code });
  let s = await state(code);
  ok(s.lot === null && s.auction.status === 'setup' && s.teams.every((t) => t.ready), 'practice cleared, captains stay ready');
  await rpc(ORG, 'start_auction', { p_code: code, p_practice: false });
  await no(rpc(ORG, 'end_practice', { p_code: code }), 'Only a practice');
  s = await state(code);
  ok(s.auction.places === 7 && s.auction.a_cap === 2, '28 players, 4 teams: 7 places, 2 Group A each');

  // ── bidding
  await rpc(ORG, 'next_player', { p_code: code });
  s = await state(code);
  const lot = s.lot.id, bid = (t, amt, l = lot) => rpc(null, 'place_bid', { p_key: keys[t], p_lot: l, p_amount: amt });
  ok(s.players.find((p) => p.id === s.lot.player_id).grp === 'A' && s.lot.next === 10, 'Group A first, base 10');
  ok(s.teams[0].max === 40, 'first maximum 40');
  await no(rpc(ORG, 'next_player', { p_code: code }), 'Finish the current');
  await bid(t1, 10);
  await no(bid(t1, 11), 'already have the highest');
  await no(bid(t2, 10), 'Another team bid first');
  await no(bid(t2, 40), 'Another team bid first');
  let amt = 10;
  for (let i = 0; amt < 40; i++) { amt = (await state(code)).lot.next; await bid(i % 2 ? t1 : t2, amt); }
  ok((await state(code)).lot.next === null, 'nothing above 40');
  await rpc(ORG, 'pause_auction', { p_code: code, p_pause: true });
  await no(bid(t3, 40), 'paused');
  await timeUp(); await rpc(null, 'settle', { p_code: code });
  ok((await state(code)).lot.status === 'open', 'a paused player is not sold');
  await rpc(ORG, 'pause_auction', { p_code: code, p_pause: false });
  await rpc(null, 'settle', { p_code: code });
  ok((await state(code)).lot.status === 'open', 'settle does nothing before time');
  await timeUp();
  await bid(t3, 40);                                    // late: must not count, and must not undo the sale
  s = await state(code);
  const winner = s.lot.team_id;
  ok(s.lot.status === 'sold' && winner !== t3 && s.teams.find((t) => t.id === winner).left === 60, 'late bid ignored, sold for 40');

  // ── the ₹12 Lakh example from the rules: two at 40, 5 more to buy, 20 left
  await db.exec(`update players set team_id = ${t3}, price = 40, status = 'placed' where id in (select id from players where auction_id = (select id from auctions where code = '${code}') and grp = 'A' and status = 'waiting' limit 2)`);
  await rpc(ORG, 'next_player', { p_code: code });
  s = await state(code);
  ok(s.teams.find((t) => t.id === t3).max === 0, 'two Group A players already: cannot bid on a third');
  ok((await db.query(`select team_max(a, ${t3}, 'B') m from auctions a where code = '${code}'`)).rows[0].m === 12, 'maximum is 12');

  // ── cancel, organiser bid, new link
  await rpc(ORG, 'organiser_bid', { p_code: code, p_team: t1, p_lot: s.lot.id, p_amount: 10 });
  await no(rpc(ORG, 'cancel_lot', { p_code: code, p_lot: s.lot.id, p_reason: ' ' }), 'reason');
  await rpc(ORG, 'cancel_lot', { p_code: code, p_lot: lot, p_reason: 'Wrong player called' });
  s = await state(code);
  ok(s.teams.find((t) => t.id === winner).left === 100 && s.players.filter((p) => p.status === 'waiting').length === 26, 'cancelled sale returns money and player');
  await rpc(ORG, 'new_link', { p_code: code, p_team: t2 });
  await no(rpc(null, 'place_bid', { p_key: keys[t2], p_lot: s.lot.id, p_amount: 11 }), 'can no longer bid');
  const log = await rpc(null, 'auction_log', { p_code: code });
  ok(log.some((g) => g.kind === 'cancel' && g.note === 'Wrong player called') && log.some((g) => g.kind === 'bid' && g.by_organiser) && log.some((g) => g.kind === 'link'), 'record shows cancel, organiser bid, new link');
  ok((await rpc(null, 'auction_log', { p_code: code, p_after: log.at(-1).id })).length === 0, 'only new entries are sent');
  ok((await db.query('select count(*)::int n from realtime.sent')).rows[0].n > 0, 'open pages are told');
}

// ── whole auctions with random bidding: everybody gets a team and no rule is ever broken
for (const [nTeams, groups, eager] of [[4, 'AAAAAABBBBBBBBCCCCCCCCCCCC', .8], [3, 'AAAAABBBCC', .97], [4, 'AABBCCCC', .25], [2, 'AAAAAAA', .5], [5, 'ABBBBCCCCCCC', 0]]) {
  const { code, teams, keys } = await setup(nTeams, groups);
  await rpc(ORG, 'start_auction', { p_code: code, p_practice: false });
  for (let guard = 0; ; guard++) {
    ok(guard < 200, 'auction ends'); if (guard >= 200) break;
    await rpc(ORG, 'next_player', { p_code: code });
    let s = await state(code);
    if (s.auction.status === 'finished') break;
    while (s.lot.status === 'open') {
      const can = s.teams.filter((t) => t.id !== s.lot.team_id && s.lot.next !== null && t.max >= s.lot.next);
      if (!can.length || Math.random() > eager) { await timeUp(); await rpc(null, 'settle', { p_code: code }); }
      else await rpc(null, 'place_bid', { p_key: keys[can[Math.floor(Math.random() * can.length)].id], p_lot: s.lot.id, p_amount: s.lot.next });
      s = await state(code);
    }
  }
  const s = await state(code), where = `${nTeams} teams, ${groups}, ${eager}`;
  ok(s.players.every((p) => p.status === 'placed' && teams.includes(p.team_id)), 'everybody has a team: ' + where);
  ok(s.teams.every((t) => t.left >= 0), 'nobody overspends: ' + where);
  ok(s.players.every((p) => p.price <= s.auction.max_bid), 'nobody above the limit: ' + where);
  ok(teams.every((t) => s.players.filter((p) => p.team_id === t).length <= s.auction.places), 'equal places: ' + where);
  await no(rpc(ORG, 'next_player', { p_code: code }), 'not running');
}
console.log(fails ? `${fails} FAILED` : 'ALL OK'); process.exit(fails ? 1 : 0);
