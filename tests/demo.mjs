// npm run demo: the practice server with a ready IPL-style auction. You run the auction and are captain of the first team;
// the computer bids for the other teams with the same private links and the same rules. "npm run demo -- --fast" skips the waiting and plays all teams.
import { autoRules } from '../src/lib/rules.ts';
import { groupMatches, timeOf } from '../src/lib/fixtures.ts';
import { readdirSync, readFileSync } from 'fs';
import { crease, innings as cardOf, over as overOf } from '../src/lib/scoring.ts';
const ORG = '00000000-0000-0000-0000-000000000001', DIR = new URL('./demo/', import.meta.url);
const TEAMS = [['Mumbai Indians', 'Rohit Sharma'], ['Chennai Super Kings', 'MS Dhoni'], ['Royal Challengers Bengaluru', 'Virat Kohli'], ['Kolkata Knight Riders', 'Ajinkya Rahane']];
const PLAYERS = {
  A: { 'Jasprit Bumrah': 'Bowler', 'Hardik Pandya': 'All-rounder', 'KL Rahul': 'Wicketkeeper', 'Rishabh Pant': 'Wicketkeeper', 'Suryakumar Yadav': 'Batter', 'Ravindra Jadeja': 'All-rounder', 'Shubman Gill': 'Batter', 'Rashid Khan': 'Bowler' },
  B: { 'Shreyas Iyer': 'Batter', 'Sanju Samson': 'Wicketkeeper', 'Mohammed Shami': 'Bowler', 'Yuzvendra Chahal': 'Bowler', 'Axar Patel': 'All-rounder', 'Jos Buttler': 'Wicketkeeper', 'Kuldeep Yadav': 'Bowler', 'Mohammed Siraj': 'Bowler' },
  C: { 'Ruturaj Gaikwad': 'Batter', 'Yashasvi Jaiswal': 'Batter', 'Arshdeep Singh': 'Bowler', 'Shivam Dube': 'All-rounder', 'Tilak Varma': 'Batter', 'Washington Sundar': 'All-rounder', 'Bhuvneshwar Kumar': 'Bowler', 'Trent Boult': 'Bowler' },
};

const MOST = { A: 330, B: 200, C: 90 };                // about the most a team pays, in steps of 10,000
async function make(db, rpc, p_code, p_name) {
  const org = (fn, args) => rpc(ORG, fn, { p_code, ...args }), state = () => rpc(null, 'auction_state', { p_code });
  const made = await rpc(ORG, 'create_auction', { p_name });
  await db.query('update auctions set code = $1 where code = $2', [p_code, made]);
  await org('save_rules', { p: autoRules(1000, 6, 3) });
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
  // One bid or one accepted link per call. false = nobody wants to bid more.
  const step = async (skip) => {
    const now = await state(), l = now.lot, bots = now.teams.slice(skip);
    if (bots.some((t) => !t.ready)) {
      const links = await org('team_links');           // also after a new link
      for (const t of bots) if (!t.ready) keys[t.id] = await rpc(null, 'accept_rules', { p_token: links[t.id], p_version: now.auction.version });
    }
    if (l?.status !== 'open' || l.paused_left !== null) return true;
    const most = MOST[now.players.find((p) => p.id === l.player_id).grp];
    const can = bots.filter((t) => t.id !== l.team_id && l.next !== null && l.next <= Math.min(t.max, want[l.id + '-' + t.id] ??= most * (.2 + Math.random() * .8)));
    if (!can.length) return false;
    await rpc(null, 'place_bid', { p_key: keys[can[Math.floor(Math.random() * can.length)].id], p_lot: l.id, p_amount: l.next });
    return true;
  };
  const timeUp = async () => { await db.query(`update lots set ends_at = clock_timestamp() where status = 'open' and paused_left is null and auction_id = (select id from auctions where code = $1)`, [p_code]); await rpc(null, 'settle', { p_code }); };
  return { org, state, step, timeUp };
}

export async function demo(db, rpc, fast) {
  // the demo organiser is also the site owner; the helper account has sent a payment
  await db.query('insert into admins values ($1)', [ORG]);
  await rpc(ORG, 'save_payment', { p_upi: 'demo@upi', p_payee: 'Demo Owner', p_contact: '' });
  await rpc('00000000-0000-0000-0000-000000000002', 'place_order', { p_service: 'auction', p_utr: '123456789012' });
  const old = await make(db, rpc, 'iplresult', 'IPL Style Demo: finished');
  await old.step(0);
  await old.org('start_auction', { p_practice: false });
  while (await old.org('next_player'), (await old.state()).auction.status !== 'finished') { while ((await old.state()).lot.status === 'open') if (!await old.step(0)) await old.timeUp(); }

  // a tournament with the teams of that auction: some league results are in, one match is live
  const cup = await rpc(ORG, 'create_tournament', { p_name: 'IPL Style Demo Cup' }), t = (fn, args) => rpc(ORG, fn, { p_code: 'iplcup', ...args });
  await db.query(`update tournaments set code = 'iplcup' where code = $1`, [cup]);
  await t('save_tournament', { p: { status: 'live', starts_on: '2027-01-16', ends_on: '2027-01-17', place: 'Society Ground', overs: 10 } });
  await t('import_auction', { p_auction: 'iplresult' });
  const { sides } = await t('tournament_state');
  await t('add_matches', { p_matches: groupMatches(sides).map(([side1, side2], i) => ({ side1, side2, at: timeOf('2027-01-16T08:00', i, 3, 120), venue: 'Society Ground' })) });
  const { matches } = await t('tournament_state'), scores = [[92, 4, 60, 85, 7, 60], [74, 10, 54, 75, 3, 48], [101, 5, 60, 88, 10, 58]]; 
  for (const [i, [r1, w1, b1, r2, w2, b2]] of scores.entries()) await t('save_match', { p_match: matches[i].id, p: { status: r2 === null ? 'live' : 'done', r1, w1, b1, r2, w2, b2, bat_first: matches[i].side1, toss_winner: matches[i][i % 2 ? 'side2' : 'side1'], umpires: 'Umpire One, Umpire Two' } });
  for (const m of matches.slice(0, 4)) await t('set_lineup', { p_match: m.id, p_members: sides.filter((s) => s.id === m.side1 || s.id === m.side2).flatMap((s) => s.members.map((p) => p.id)) });

  // the fourth match is live, ball by ball: the first innings is complete, the second is in the 7th over
  const m4 = matches[3], xi = [m4.side1, m4.side2].map((id) => sides.find((s) => s.id === id).members.map((p) => p.id)), list = [];
  await t('save_match', { p_match: m4.id, p: { toss_winner: m4.side1, bat_first: m4.side1, umpires: 'Umpire One, Umpire Two' } });
  const plan = '1 4 0 2 1 6 0 1 w 1 4 1 W 0 1 2 1 4 0 6 1 1 l 0 1 4 R 1 2 0'.split(' ');
  for (const [innings, count] of [[1, 99], [2, 40]]) for (let i = 0; i < count; i++) {
    const [bat, bowl] = innings === 1 ? xi : [xi[1], xi[0]], now = cardOf(list, innings);
    if (overOf(list, innings, 10, 10) || now.wickets >= bat.length - 1) break;
    const at = crease(list, innings), used = now.batters.map((b) => b.id), fresh = bat.filter((p) => !used.includes(p)), k = plan[(i * 7 + innings) % plan.length], run = Number(k) || 0;
    const ball = { innings, striker: at.striker ?? fresh.shift(), non_striker: at.non_striker ?? fresh.shift() ?? null, bowler: at.bowler ?? bowl[(now.overs.length + 1) % 5], bat: k === 'R' ? 1 : run, kind: k === 'w' ? 'wide' : k === 'l' ? 'legbye' : '', extra: k === 'w' || k === 'l' ? 1 : 0, wicket: k === 'W' ? 'caught' : k === 'R' ? 'runout' : null, fielder: k === 'W' || k === 'R' ? bowl[i % bowl.length] : null };
    ball.out_id = ball.wicket ? ball.striker : null;
    await t('score_ball', { p_match: m4.id, p_after: list.at(-1)?.id ?? null, p: ball });
    list.push({ ...ball, id: (await t('match_card', { p_match: m4.id })).balls.at(-1).id });
  }

  await t('add_news', { p_side: null, p_body: 'Please reach the ground 30 minutes before your match.' });

  const { step, timeUp } = await make(db, rpc, 'ipldemo', 'IPL Style Demo Auction');
  (async function play() {
    try {
      if (!await step(fast ? 0 : 1) && fast) await timeUp();
    } catch (e) { if (!/first|paused|not running/.test(e.message)) console.log('Demo captain:', e.message); }   // somebody was quicker
    setTimeout(play, fast ? 50 : 1200 + Math.random() * 1500);
  })();
  console.log('Demo is ready. Run "npm run dev" in a second window, then open /organiser/ (sign in with one click) and /live/?a=ipldemo (guest) or /tournament/?t=iplcup');
}
