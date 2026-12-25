// The auction a visitor can play on the home page. Made-up names, the real standard rules, no server.
import { highestBid, ladder } from '../lib/explain';
import { DEFAULTS as N, rupees } from '../lib/rules';
import { $ } from './room';

const TEAMS = ['Blue Tigers', 'Thunder XI', 'Royal Strikers', 'Green Eagles'];     // the visitor is the first one
const LOTS = [['Rohan Patil', 0, 'All-rounder', 7], ['Aditya Kulkarni', 0, 'Fast bowler', 23], ['Sameer Shaikh', 1, 'Wicketkeeper', 1], ['Kunal Jadhav', 1, 'Opening batter', 45], ['Vivek More', 2, 'Spinner', 11]] as const;
const CLOCK = 8;                                                                     // seconds; a real auction has 15
let i = 0, left = N.purse, squad: string[] = [], price: number, top: number, limits: number[], ends = 0, reply = 0, state: 'wait' | 'open' | 'sold' = 'wait';

const next = () => ladder(N, price)[1] ?? 0;
const mine = () => highestBid(N, left, N.squad - squad.length);
function draw() {
  const [name, grp, role, number] = LOTS[i], now = next(), secs = state === 'open' ? Math.max(0, Math.ceil((ends - Date.now()) / 1000)) : CLOCK, b = $<HTMLButtonElement>('#t-bid');
  $('#t-kind').textContent = state === 'sold' ? 'Sold' : `Group ${'ABC'[grp]} · ${role}`;
  $('#t-who').textContent = name;
  $('#t-back').textContent = name.split(' ')[1].toUpperCase();
  $('#t-no').textContent = String(number);
  $('#t-price').textContent = rupees(price);
  $('#t-top').textContent = `${state === 'sold' ? 'to' : 'Highest:'} ${TEAMS[top]}${top ? '' : ' (you)'}`;
  $('#t-secs').textContent = state === 'sold' ? '✓' : String(secs);
  $('#t-clock').style.setProperty('--p', String(state === 'open' ? (ends - Date.now()) / CLOCK / 10 : 100));
  $('#t-clock').classList.toggle('low', state === 'open' && secs <= 3);
  $('#try').classList.toggle('is-sold', state === 'sold');
  document.querySelectorAll('#t-teams li').forEach((e, k) => e.classList.toggle('top', k === top));
  $('#t-left').textContent = `${rupees(left)} left · ${squad.length} of ${N.squad} players`;
  const last = i === LOTS.length - 1, able = now > 0 && now <= mine();
  b.textContent = state === 'sold' ? (last ? 'Play again' : 'Next player') : !top ? 'You are the highest bidder' : able ? `Bid ${rupees(now)}` : 'You cannot bid higher';
  b.setAttribute('aria-disabled', String(state !== 'sold' && (!top || !able)));       // not disabled: the keyboard focus must stay here
}
function open(n: number) {
  i = n; state = 'wait'; ends = 0;
  if (!n) { left = N.purse; squad = []; }
  price = N.bases[LOTS[i][1]]; top = 1 + i % 3;
  limits = TEAMS.map(() => price + 20 + Math.round(Math.random() * 14) * 10);
  $('#t-say').textContent = n ? `Next: ${LOTS[i][0]}` : 'You are the captain of Blue Tigers. Press the button to bid.';
  draw();
}
function bid(team: number) {
  price = next(); top = team; state = 'open'; ends = Date.now() + CLOCK * 1000;
  $('#t-price').animate?.([{ transform: 'translateY(.35em)', opacity: .2 }, { transform: 'none', opacity: 1 }], { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
  $('#t-say').textContent = team ? `${TEAMS[team]} bid ${rupees(price)}` : `You bid ${rupees(price)}`;
  if (price >= N.max_bid) return sold();                                             // the first bid at the limit wins at once
  reply = team ? 0 : Date.now() + 900 + Math.random() * 2200;
  draw();
}
function sold() {
  state = 'sold';
  if (!top) {
    left -= price; squad.push(LOTS[i][0]);
    document.querySelector('.hero .six')?.getAnimations().forEach((a) => { a.currentTime = 1700; a.play(); });      // you won: a six over the buildings
  }
  $('#t-say').textContent = top ? `${LOTS[i][0]} goes to ${TEAMS[top]} for ${rupees(price)}` : `You bought ${LOTS[i][0]} for ${rupees(price)}`;
  draw();
}
$('#t-bid').addEventListener('click', (e) => {
  if ((e.currentTarget as HTMLElement).getAttribute('aria-disabled') === 'true') return;
  if (state === 'sold') open((i + 1) % LOTS.length); else bid(0);
});
setInterval(() => {
  if (state !== 'open') return;
  if (Date.now() >= ends) return sold();
  if (reply && Date.now() >= reply) {
    reply = 0;
    const rivals = [1, 2, 3].filter((k) => limits[k] >= next());
    if (rivals.length && next()) return bid(rivals[Math.floor(Math.random() * rivals.length)]);
  }
  draw();
}, 100);
open(0);
