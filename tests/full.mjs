import { highestBid } from '../src/lib/explain.ts';
import { autoRules } from '../src/lib/rules.ts';
import { no, ok, ORG, rpc, setup, state, timeUp } from './kit.mjs';

// ── whole auctions with random bidding: everybody gets a team and no rule is ever broken
export async function play(cases) { for (const [nTeams, groups, eager] of cases) {
  const { code, teams, keys } = await setup(nTeams, groups, autoRules(1000, Math.ceil(groups.length / nTeams), Math.max(...[...groups].map((g) => g.charCodeAt(0) - 64))));
  await rpc(ORG, 'start_auction', { p_code: code, p_practice: false });
  for (let guard = 0; ; guard++) {
    ok(guard < 200, 'auction ends'); if (guard >= 200) break;
    await rpc(ORG, 'next_player', { p_code: code });
    let s = await state(code);
    if (s.auction.status === 'finished') break;
    while (s.lot.status === 'open') {
      for (const t of s.teams) if (t.max) ok(t.max === highestBid(s.auction, t.left, s.auction.places - s.players.filter((p) => p.team_id === t.id).length), 'the explanation shows the real maximum');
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
  const sizes = teams.map((t) => s.players.filter((p) => p.team_id === t).length);
  ok(Math.max(...sizes) - Math.min(...sizes) <= 1 && Math.min(...sizes) >= 6 && Math.max(...sizes) <= 15, `teams of ${sizes}: ` + where);
  ok(teams.every((t) => [...new Set(groups)].every((g) => s.players.filter((p) => p.team_id === t && p.grp === g && p.price).length <= Math.ceil([...groups].filter((x) => x === g).length / nTeams))), 'groups shared equally: ' + where);
  await no(rpc(ORG, 'next_player', { p_code: code }), 'not running');
} }
