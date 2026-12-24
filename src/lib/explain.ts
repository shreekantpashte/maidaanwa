// Short explanations with the real numbers: the info icons, and how the highest bid is worked out.
import { rupees, type Lang, type RuleNumbers } from './rules.ts';

/** Same formula as team_max() in schema.sql: the limit for one player, or what is left after keeping `reserve` for every other empty place. */
export const highestBid = (n: RuleNumbers, left: number, empty: number) => Math.max(0, Math.min(n.max_bid, left - n.reserve * (empty - 1)));

/** The next prices after the base price of Group A. */
export function ladder(n: RuleNumbers, from: number) {
  const out = [from];
  while (out.at(-1)! < n.max_bid) out.push(Math.min(n.max_bid, out.at(-1)! + (out.at(-1)! < n.step_from ? n.step_low : n.step_high)));
  return out;
}

const WORDS = {
  en: { title: 'How is the highest bid worked out?', formula: 'Money left − money kept for the other empty places = highest bid', cap: (m: string) => `But never more than ${m} for one player.`, head: ['Players bought', 'Money left', 'Kept for other places', 'Highest bid now'], note: 'Example: a team that always pays its highest bid.' },
  hi: { title: 'सबसे ऊँची बोली कैसे तय होती है?', formula: 'बचे रुपये − बाकी खाली जगहों के लिए रखे रुपये = सबसे ऊँची बोली', cap: (m: string) => `लेकिन एक खिलाड़ी पर ${m} से ज़्यादा कभी नहीं।`, head: ['खरीदे खिलाड़ी', 'बचे रुपये', 'बाकी जगहों के लिए', 'अभी सबसे ऊँची बोली'], note: 'उदाहरण: एक टीम जो हर बार अपनी सबसे ऊँची बोली लगाती है।' },
  mr: { title: 'सर्वात मोठी बोली कशी ठरते?', formula: 'उरलेले रुपये − इतर रिकाम्या जागांसाठी राखलेले रुपये = सर्वात मोठी बोली', cap: (m: string) => `पण एका खेळाडूवर ${m} पेक्षा जास्त कधीच नाही.`, head: ['घेतलेले खेळाडू', 'उरलेले रुपये', 'इतर जागांसाठी राखलेले', 'आता सर्वात मोठी बोली'], note: 'उदाहरण: एक टीम जी प्रत्येक वेळी आपली सर्वात मोठी बोली लावते.' },
};

export function limitsHtml(n: RuleNumbers, lang: Lang = 'en') {
  const w = WORDS[lang], m = (x: number) => rupees(x, lang);
  let left = n.purse;
  const rows = Array.from({ length: Math.min(5, n.squad) }, (_, i) => {
    const top = highestBid(n, left, n.squad - i), row = [`${i} / ${n.squad}`, m(left), m(n.reserve * (n.squad - i - 1)), `<b>${m(top)}</b>`];
    left -= top;
    return `<tr>${row.map((c) => `<td>${c}</td>`).join('')}</tr>`;
  }).join('');
  return `<h3>${w.title}</h3><p><b>${w.formula}</b><br />${w.cap(m(n.max_bid))}</p>
    <div class="scroll" tabindex="0" role="group" aria-label="${w.title}"><table class="calc num"><thead><tr>${w.head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div><p class="muted">${w.note}</p>`;
}

/** Texts behind the info icons on the organiser page. */
export function info(key: string, n: RuleNumbers): [title: string, text: string] {
  const r = rupees, group = 'ABCDEFGHIJ'[Number(key.slice(4))], top = n.bases[0], steps = ladder(n, top);
  if (group && key.startsWith('base')) return [`Base price, Group ${group}`, `The first bid for every Group ${group} player is ${r(n.bases[Number(key.slice(4))])}. After that, each bid goes up by the bid step.`];
  return ({
    event_at: ['Date and time', 'Shown on the live screen before the auction starts. The auction does not start by itself: you press the button.'],
    timer: ['Seconds after each bid', `After every bid the clock starts again from ${n.timer} seconds. The first bid for a player gets double time: ${n.timer * 2} seconds. When the clock reaches zero, the highest bid wins.`],
    squad: ['Players per team', `How many players each team will buy, without the captain. It is used to set the prices: bigger teams get lower prices, so the money lasts. The real team size comes from your player list: players ÷ teams. All teams end up equal, or one player apart.`],
    groups: ['Player groups', 'Put players of similar strength in one group. Group A is the strongest and comes first. Each group has its own base price. Every group is shared equally: with 8 players in a group and 4 teams, each team can buy 2 of them.'],
    purse: ['Money per team', `Every team starts with ${r(n.purse)}. It is pretend money. Money left at the end is worth nothing.`],
    max_bid: ['Most for one player', `No team can bid more than ${r(n.max_bid)} for one player. Nobody can go above it, so the first team to bid ${r(n.max_bid)} gets the player. This stops one team from spending everything on one star.`],
    reserve: ['Money kept per empty place', `${r(n.reserve)} stays locked for every place a team must still fill, so no team runs out of money. Example: with 4 other places to fill, ${r(n.reserve * 4)} is locked. Unsold players also come back at this price. It cannot be more than the lowest base price.`],
    step_low: ['Bid step', `Each bid is ${r(n.step_low)} higher than the last one, until the price reaches ${r(n.step_from)}.`],
    step_from: ['Bigger step from', `When the price reaches ${r(n.step_from)}, the bigger step begins. This makes costly players go faster.`],
    step_high: ['Bigger bid step', `From ${r(n.step_from)}, each bid is ${r(n.step_high)} higher. Bids for a Group A player: ${steps.length > 14 ? [...steps.slice(0, 12).map((x) => x / 10), '…', n.max_bid / 10].join(', ') : steps.map((x) => x / 10).join(', ')} (₹ Lakh).`],
    list: ['Player list', `Name: full name, each name only once. Group: a letter from A to J, where A is the strongest. Role: Batter, Bowler, All-rounder or Wicketkeeper; it can be empty. In a file with headings, the columns can be in any order. You can add more players later: names already in the list are skipped.`],
  } as Record<string, [string, string]>)[key];
}
