// npm run demo: the practice server with a ready IPL-style auction. You run the auction and are captain of the first team;
// the computer bids for the other teams with the same private links and the same rules. "npm run demo -- --fast" skips the waiting and plays all teams.
import { readdirSync, readFileSync } from 'fs';
const ORG = '00000000-0000-0000-0000-000000000001', DIR = new URL('./demo/', import.meta.url);
const TEAMS = [['Mumbai Indians', 'Rohit Sharma'], ['Chennai Super Kings', 'MS Dhoni'], ['Royal Challengers Bengaluru', 'Virat Kohli'], ['Kolkata Knight Riders', 'Ajinkya Rahane']];
const PLAYERS = {
  A: { 'Jasprit Bumrah': 'Bowler', 'Hardik Pandya': 'All-rounder', 'KL Rahul': 'Wicketkeeper', 'Rishabh Pant': 'Wicketkeeper', 'Suryakumar Yadav': 'Batter', 'Ravindra Jadeja': 'All-rounder', 'Shubman Gill': 'Batter', 'Rashid Khan': 'Bowler' },
  B: { 'Shreyas Iyer': 'Batter', 'Sanju Samson': 'Wicketkeeper', 'Mohammed Shami': 'Bowler', 'Yuzvendra Chahal': 'Bowler', 'Axar Patel': 'All-rounder', 'Jos Buttler': 'Wicketkeeper', 'Kuldeep Yadav': 'Bowler', 'Mohammed Siraj': 'Bowler' },
  C: { 'Ruturaj Gaikwad': 'Batter', 'Yashasvi Jaiswal': 'Batter', 'Arshdeep Singh': 'Bowler', 'Shivam Dube': 'All-rounder', 'Tilak Varma': 'Batter', 'Washington Sundar': 'All-rounder', 'Bhuvneshwar Kumar': 'Bowler', 'Trent Boult': 'Bowler' },
};

export async function demo(db, rpc, fast) {
  const p_code = 'ipldemo', org = (fn, args) => rpc(ORG, fn, { p_code, ...args }), state = () => rpc(null, 'auction_state', { p_code });
  const made = await rpc(ORG, 'create_auction', { p_name: 'IPL Style Demo Auction' });
  await db.query('update auctions set code = $1 where code = $2', [p_code, made]);
  for (const [p_name, p_captain] of TEAMS) await org('add_team', { p_name, p_captain });
  await org('add_players', { p_players: Object.entries(PLAYERS).flatMap(([grp, list]) => Object.entries(list).map(([name, role]) => ({ name, grp, role }))) });
  const s = await state();
  for (const [p_kind, list] of [['team', s.teams], ['player', s.players]]) {
    const files = readdirSync(new URL(p_kind + 's/', DIR));
    for (const x of list) if (files.includes(x.name + '.jpg')) {
      await org('set_picture', { p_kind, p_id: x.id, p_pic: 'data:image/jpeg;base64,' + readFileSync(new URL(`${p_kind}s/${x.name}.jpg`, DIR), 'base64') });
    }
  }

  const keys = {}, want = {};                          // want: what a team would pay for the player on the stage
  const MOST = { A: 330, B: 200, C: 90 };
  (async function play() {
    try {
      const now = await state(), l = now.lot, bots = fast ? now.teams : now.teams.slice(1), links = await org('team_links');
      for (const t of bots) if (!t.ready) keys[t.id] = await rpc(null, 'accept_rules', { p_token: links[t.id] });   // also after a new link
      if (l?.status === 'open' && l.paused_left === null) {
        const most = MOST[now.players.find((p) => p.id === l.player_id).grp];
        const can = bots.filter((t) => t.id !== l.team_id && l.next !== null && l.next <= Math.min(t.max, want[l.id + '-' + t.id] ??= most * (.2 + Math.random() * .8)));
        if (can.length) await rpc(null, 'place_bid', { p_key: keys[can[Math.floor(Math.random() * can.length)].id], p_lot: l.id, p_amount: l.next });
        else if (fast) { await db.exec(`update lots set ends_at = clock_timestamp() where status = 'open' and paused_left is null`); await rpc(null, 'settle', { p_code }); }
      }
    } catch (e) { if (!/first|paused|not running/.test(e.message)) console.log('Demo captain:', e.message); }   // somebody was quicker
    setTimeout(play, fast ? 50 : 1200 + Math.random() * 1500);
  })();
  console.log('Demo is ready. Run "npm run dev" in a second window, then open /organiser/?a=ipldemo and /live/?a=ipldemo');
}
