// The launch offer ends by itself, here and in the database. supabase/partners.sql has the same day and prices (a test compares them).
export const LAUNCH = { end: '2027-04-01T00:00:00+05:30', last: '31 March 2027' }, launch = Date.now() < Date.parse(LAUNCH.end);
/** Launch price now, normal price afterwards. `was` is always the normal price. */
const cost = (now: number, was: number) => ({ price: launch ? now : was, was });
// The three services. Prices are real rupees for one event.
export const PLANS = [
  { id: 'full', name: 'Full tournament', ...cost(999, 1999), ready: true, text: 'Everything, from making the teams to the champions.', best: 'You run the whole event' },
  { id: 'auction', name: 'Auction only', ...cost(499, 999), ready: true, text: 'Only the teams: by auction or by lucky draw.', best: 'You need fair teams, nothing more' },
  { id: 'score', name: 'Scorecard only', ...cost(299, 499), ready: true, text: 'Only the scores: every ball, live.', best: 'You need only live scores' },
] as const;
/** What each plan has, for the pricing page. The three parts are also the three marks on every plan. */
export const PARTS = [
  { name: 'Make the teams', short: 'Auction or lucky draw', in: ['full', 'auction'], items: ['Live auction with pretend money', 'Or a lucky draw, without money', '2 to 30 teams, 6 to 15 players in each', 'Private link for every captain', 'Live page for the big screen', 'Late players and replacements'] },
  { name: 'Run the tournament', short: 'Fixtures and points table', in: ['full'], items: ['Fixtures: league, groups or knockout', 'Points table with net run rate', 'Playoffs and final', 'Public page with fixtures, table and results', 'Announcements and WhatsApp messages', 'Teams come over from the auction or draw'] },
  { name: 'Score the matches', short: 'Live ball-by-ball score', in: ['full', 'score'], items: ['Every ball on a phone, also without internet', 'Live score link for families', 'Batting and bowling cards', 'Player report, Excel and PDF', 'Helpers who score for you'] },
] as const;
/** Several full tournaments, paid at once. The owner uses them or gives them away. Same prices in supabase/partners.sql. */
export const PACKS = [
  { id: 'pack3', name: 'Starter 3', events: 3, ...cost(2299, 4499) }, { id: 'pack6', name: 'Season 6', events: 6, ...cost(3999, 7499) },
  { id: 'pack12', name: 'Year 12', events: 12, ...cost(6999, 11999) }, { id: 'pack25', name: 'Association 25', events: 25, ...cost(11999, 19999) },
] as const;
/** With a partner code: what the organiser saves, and what the partner gets. */
export const NORMAL: Record<'off' | 'share', Record<string, number>> = { off: { full: 200, auction: 100, score: 50 }, share: { full: 300, auction: 150, score: 75 } };
export const OFF: Record<string, number> = launch ? { full: 100, auction: 50, score: 30 } : NORMAL.off, SHARE: Record<string, number> = launch ? { full: 150, auction: 75, score: 40 } : NORMAL.share;
export const itemOf = (id: string) => [...PLANS, ...PACKS].find((x) => x.id === id);
export const inr = (n: number) => '₹' + n.toLocaleString('en-IN');
/** What works without a plan. The database has the same numbers (supabase/free-demo.sql); a test compares them. */
export const DEMO = { players: 6, overs: 2, teams: 4, squad: 6 };
/** Money back within this many days, if the plan is not used. Same number in supabase/refunds.sql. */
export const REFUND_DAYS = 7;
