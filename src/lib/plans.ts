// The three services. Prices are real rupees for one event; supabase/payments.sql has the same numbers (a test compares them).
export const PLANS = [
  { id: 'full', name: 'Full tournament', price: 1999, ready: true, text: 'From the player auction to the champions.',
    items: ['One real player auction', 'One tournament with its own public page', 'Fixtures: league, groups or knockout', 'Ball-by-ball scorecards, results and points table', 'Player report, Excel and PDF for your records', 'Helpers, announcements and WhatsApp messages', 'Searchable help and two PDF guides'] },
  { id: 'auction', name: 'Auction only', price: 999, ready: true, text: 'You already have a tournament. You need fair teams.',
    items: ['One real player auction', '2 to 30 teams, 6 to 15 players in each', 'Private bidding link for every captain', 'Live page for the big screen and families', 'Late players and replacements after the auction', 'Searchable help and a PDF guide'] },
  { id: 'score', name: 'Scorecard only', price: 499, ready: true, text: 'You only want to score your matches.',
    items: ['All matches of one event', 'Score every ball on a phone', 'Batting and bowling cards', 'Player report, Excel and PDF for your records', 'A live link for everyone at home', 'Helpers who score for you', 'Searchable help and a PDF guide'] },
] as const;
/** Several full tournaments, paid at once. The owner uses them or gives them away. Same prices in supabase/partners.sql. */
export const PACKS = [
  { id: 'pack3', name: 'Starter 3', events: 3, price: 4499 }, { id: 'pack6', name: 'Season 6', events: 6, price: 7499 },
  { id: 'pack12', name: 'Year 12', events: 12, price: 11999 }, { id: 'pack25', name: 'Association 25', events: 25, price: 19999 },
] as const;
/** With a partner code: what the organiser saves, and what the partner gets. */
export const OFF: Record<string, number> = { full: 200, auction: 100, score: 50 }, SHARE: Record<string, number> = { full: 300, auction: 150, score: 75 };
export const itemOf = (id: string) => [...PLANS, ...PACKS].find((x) => x.id === id);
export const inr = (n: number) => '₹' + n.toLocaleString('en-IN');
/** What works without a plan. The database has the same numbers (supabase/free-demo.sql); a test compares them. */
export const DEMO = { players: 6, overs: 2, teams: 4, squad: 6 };
/** Money back within this many days, if the plan is not used. Same number in supabase/refunds.sql. */
export const REFUND_DAYS = 7;
