// Captain's page: /bid/#<token>. The first phone to accept the rules gets the bidding key and keeps it.
import { rupees } from '../lib/rules';
import { call } from '../lib/supabase';
import { $, esc, openRoom, pic, say, set, type State } from './room';
import { showRules } from './rules-view';

const token = location.hash.slice(1), store = 'key-' + token;
type Invite = { code: string; team_id: number; used: boolean };

async function start() {
  if (!/^[0-9a-f-]{36}$/.test(token)) return say('Open this page from the link the organiser sent you.');
  const inv = await call<Invite | null>('team_invite', { p_token: token });
  if (!inv) return say('This link does not work any more. Ask the organiser for the new link.');
  const key = localStorage.getItem(store);
  if (key && await call('key_works', { p_key: key })) return room(inv, key);
  const s = await call<State>('auction_state', { p_code: inv.code });
  if (inv.used) return say('This link is already used on another phone. If that was not you, tell the organiser and ask for a new link.');
  $('#hello').textContent = `${s.teams.find((t) => t.id === inv.team_id)!.name}: ${s.auction.name}`;
  showRules($('#rules'), s.auction);
  $('#accept').hidden = false;
  $('#yes').addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true;
    try {
      const k = await call<string>('accept_rules', { p_token: token });
      localStorage.setItem(store, k);
      $('#accept').hidden = true;
      room(inv, k);
    } catch (err) { say((err as Error).message); b.disabled = false; }
  });
}

function room(inv: Invite, key: string) {
  $('#room').hidden = false;
  const b = $<HTMLButtonElement>('#bid');
  let amount: number | null = null, lot = 0, sending = false, shown = '', holdUntil = 0;

  const view = (s: State) => {
    const t = s.teams.find((x) => x.id === inv.team_id);
    if (!t) return say('Your team was removed. Ask the organiser.');
    set('#team', pic('teams', t.id) + esc(t.name));
    const l = s.lot, open = l?.status === 'open' && ['practice', 'live'].includes(s.auction.status);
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
  b.addEventListener('click', async () => {
    if (amount === null) return;
    sending = true; enable(); say(null);
    try { await call('place_bid', { p_key: key, p_lot: lot, p_amount: amount }); }
    catch (e) { say((e as Error).message); }
    await r.load();
    sending = false; enable();
  });
}

start().catch((e) => say(e.message));
