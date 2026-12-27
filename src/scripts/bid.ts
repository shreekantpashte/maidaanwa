// Captain's page: /bid/#<token>. The first phone to accept the rules gets the bidding key and keeps it.
import { rupees } from '../lib/rules';
import { call } from '../lib/supabase';
import { $, esc, openRoom, pic, say, set, type State, type Team } from './room';
import { play } from './sound';
import { showRules } from './rules-view';

const token = location.hash.slice(1), store = 'key-' + token;
type Invite = { code: string; team_id: number; used: boolean };

async function start() {
  if (!/^[0-9a-f-]{36}$/.test(token)) return say('Open this page from the link the organiser sent you.');
  const inv = await call<Invite | null>('team_invite', { p_token: token });
  if (!inv) return say('This link does not work any more. Ask the organiser for the new link.');
  const key = localStorage.getItem(store);
  if (key && await call('key_works', { p_key: key })) return room(inv, key);
  let s = await call<State>('auction_state', { p_code: inv.code });
  if (inv.used) return say('This link is already used on another phone. If that was not you, tell the organiser and ask for a new link.');
  $('#hello').textContent = `${s.teams.find((t) => t.id === inv.team_id)!.name}: ${s.auction.name}`;
  showRules($('#rules'), s.auction);
  if (key) say('The rules have changed. Read them and accept them again.');
  $('#accept').hidden = false;
  $('#yes').addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true;
    try {
      const k = await call<string>('accept_rules', { p_token: token, p_version: s.auction.version });
      localStorage.setItem(store, k);
      $('#accept').hidden = true; say(null);
      room(inv, k);
    } catch (err) {
      say((err as Error).message);
      const now = await call<State>('auction_state', { p_code: inv.code }).catch(() => s);
      if (now.auction.version !== s.auction.version) { s = now; showRules($('#rules'), s.auction); scrollTo(0, 0); }   // show the new rules before they can accept again
      b.disabled = false;
    }
  });
}

function room(inv: Invite, key: string) {
  $('#room').hidden = false;
  const b = $<HTMLButtonElement>('#bid');
  let amount: number | null = null, lot = 0, sending = false, shown = '', holdUntil = 0;

  const view = (s: State) => {
    const t = s.teams.find((x) => x.id === inv.team_id);
    if (!t) return say('Your team was removed. Ask the organiser.');
    if (!t.ready) return location.reload();                     // the rules changed or the link was replaced: the start of this page says what to do
    set('#team', pic('teams', t.id) + esc(t.name));
    if (s.auction.draw) {                                       // lucky draw: the cards are the buttons
      const cards = s.cards ?? [], mine = s.auction.draw_team === t.id && cards.length > 0;
      b.hidden = true; $('#calc-open').hidden = true;
      $('#why').textContent = mine ? `Your turn. Tap a card.` : s.auction.status === 'finished' ? 'Lucky draw complete' : s.auction.status === 'setup' ? 'The lucky draw has not started' : cards.length ? `${s.teams.find((x) => x.id === s.auction.draw_team)?.name} is choosing a card` : 'All cards are open';
      if (mine && !$('.bidbar').classList.contains('turn')) { play('turn'); navigator.vibrate?.([250, 120, 250]); $('#stage').scrollIntoView({ block: 'nearest' }); }
      $('.bidbar').classList.toggle('turn', mine);
      for (const c of document.querySelectorAll<HTMLButtonElement>('#cards button')) c.disabled = !mine || sending;
      return;
    }
    const l = s.lot, open = l?.status === 'open' && ['practice', 'live'].includes(s.auction.status);
    $('#calc-open').hidden = !open;
    if (open) set('#calc-text', myLimit(s, t));
    let why = `${rupees(t.left)} left`, label = 'Wait for the next player';
    amount = null;
    if (s.auction.status === 'finished') label = 'Auction complete';
    else if (s.auction.status === 'setup') label = 'The auction has not started';
    else if (open) {
      why += ` · your maximum now ${rupees(t.max!)}`;
      if (l.paused_left !== null) label = 'Paused';
      else if (l.team_id === t.id) label = `You are highest at ${rupees(l.price!)}`;
      else if (l.next === null) label = `Limit of ${rupees(s.auction.max_bid)} reached`;
      else if (!t.max) label = 'You cannot buy this player';
      else if (l.next > t.max) label = `${rupees(l.next)} is above your maximum`;
      else { amount = l.next; lot = l.id; label = `Bid ${rupees(l.next)}`; }
    }
    $('#why').textContent = why;
    if (label !== shown) {
      // the price changed under the captain's finger: hold for a moment so nobody bids more than they meant to
      if (shown.startsWith('Bid ') && label.startsWith('Bid ')) { holdUntil = Date.now() + 350; setTimeout(enable, 360); }
      shown = b.textContent = label;
    }
    enable();
  };
  const enable = () => { b.disabled = sending || amount === null || Date.now() < holdUntil; };

  const r = openRoom(inv.code, view);
  $('#cards').addEventListener('click', async (e) => {
    const c = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-card]');
    if (!c || c.disabled || sending) return;
    sending = true; say(null);
    for (const x of document.querySelectorAll<HTMLButtonElement>('#cards button')) x.disabled = true;
    try { await call('draw_card', { p_key: key, p_card: Number(c.dataset.card) }); }
    catch (err) { say((err as Error).message); }
    sending = false; await r.load();
  });
  b.addEventListener('click', async () => {
    if (amount === null) return;
    sending = true; enable(); say(null);
    try { await call('place_bid', { p_key: key, p_lot: lot, p_amount: amount }); }
    catch (e) { say((e as Error).message); }
    await r.load();
    sending = false; enable();
  });
}

/** The sum behind "your maximum now", in words. The number itself always comes from the database. */
function myLimit(s: State, t: Team) {
  const a = s.auction, mine = s.players.filter((p) => p.team_id === t.id), grp = s.players.find((p) => p.id === s.lot!.player_id)!.grp;
  const share = Math.ceil(s.players.filter((p) => p.grp === grp).length / s.teams.length), others = a.places! - mine.length - 1;
  if (!t.max) return `<h3>You cannot buy this player</h3><p>${others < 0 ? 'Your team is full.' : mine.filter((p) => p.grp === grp).length >= share ? `You already have your share of Group ${grp}: ${share} for each team.` : 'Your team has enough players. The places left belong to the other teams, so all teams stay equal.'}</p>`;
  return `<h3>Your highest bid now: ${rupees(t.max)}</h3><table class="calc num"><tbody><tr><td>Money left</td><td>${rupees(t.left)}</td></tr>
    <tr><td>Kept for ${others} other empty places (${rupees(a.reserve)} each)</td><td>−\u00a0${rupees(a.reserve * others)}</td></tr>
    <tr><td>You could spend</td><td>${rupees(t.left - a.reserve * others)}</td></tr><tr><td>Limit for one player</td><td>${rupees(a.max_bid)}</td></tr></tbody></table><p>The smaller of the last two is your highest bid.</p>`;
}

start().catch((e) => say(e.message));
