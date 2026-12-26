// "Choose players from an old event" on the setup page of an auction.
import { fromAuction, fromTotals, has, newNames, POINTS, suggest, type Old } from '../lib/again';
import type { NewPlayer } from '../lib/players';
import { totals, type Balls } from '../lib/report';
import { rupees } from '../lib/rules';
import { call } from '../lib/supabase';
import { myAuctions, myTournaments } from './account';
import type { Cup } from './cup';
import { $, esc, say, set, type State } from './room';

const LETTERS = 'ABCDEFGHIJ';
export function again(state: () => State, add: (players: NewPlayer[], b: HTMLButtonElement) => Promise<boolean>) {
  const box = $<HTMLDetailsElement>('#again'), pick = box.querySelector('select')!, form = box.querySelector('form')!, button = form.querySelector('button')!;
  let old: Old[] = [], asked = false;
  const ticked = () => [...form.querySelectorAll<HTMLInputElement>('[type=checkbox]:checked')].map((i) => Number(i.value)), group = (i: number) => form.querySelector<HTMLSelectElement>(`[data-group="${i}"]`)!;
  /** Groups for the ticked players. A group the organiser chose stays. */
  const groups = () => {
    const on = ticked(), { auction: a, teams } = state(), g = suggest(on.map((i) => old[i].points), a.bases.length, teams.length);
    on.forEach((i, n) => { const s = group(i); if (!s.dataset.own) s.value = LETTERS[g[n]]; });
    button.textContent = on.length ? `Add ${on.length} player${on.length === 1 ? '' : 's'}` : 'Add players'; button.disabled = !on.length;
  };
  const draw = () => {
    const { auction: a, teams, players } = state(), captains = teams.map((t) => t.captain), names = players.map((p) => p.name), full = newNames(old);
    set('#again-list', old.map((p, i) => {
      const why = has(captains, p.name) ? 'Is a captain now' : has(names, p.name) || has(names, full[i]) ? 'Already in the list' : '';
      return `<li><label class="tick grow"><input type="checkbox" value="${i}"${why ? ' disabled' : p.on ? ' checked' : ''} /><span><b>${esc(p.name)}</b> <span class="muted">${esc(p.team)}${why ? ` · ${why}` : ''}</span><small class="muted">${esc(p.did)}</small></span></label>${why ? '' : `<select data-group="${i}" aria-label="Group of ${esc(p.name)}">${a.bases.map((_, g) => `<option>${LETTERS[g]}</option>`).join('')}</select>`}</li>`;
    }).join(''));
    form.hidden = !old.length; groups();
  };
  box.addEventListener('toggle', async () => {
    if (!box.open) return;
    if (asked) return draw();                                          // teams or groups may have changed since
    asked = true;
    try {
      const [auctions, cups] = await Promise.all([myAuctions(), myTournaments()]);
      const list = [...cups.filter((c) => c.role !== 'scorer' && ['live', 'completed'].includes(c.status)).map((c) => ['t:' + c.code, c.name + ' (runs and wickets)']), ...auctions.filter((a) => a.status === 'finished').map((a) => ['a:' + a.code, a.name + ' (old prices)'])];
      pick.innerHTML = `<option value="">${list.length ? 'Choose an event' : 'No old event yet'}</option>` + list.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
    } catch (e) { asked = false; say((e as Error).message); }
  });
  pick.addEventListener('change', async () => {
    const want = pick.value, [kind, code] = want.split(':'); old = []; draw();
    if (!want) return;
    try {
      let list: Old[];
      if (kind === 't') { const [c, r] = await Promise.all([call<Cup>('tournament_state', { p_code: code }), call<{ balls: Balls }>('event_records', { p_code: code })]); list = fromTotals(totals(c, r.balls)); }
      else { const s = await call<State>('auction_state', { p_code: code }); list = fromAuction(s.teams, s.players, rupees); }
      if (pick.value !== want) return;                               // another event was chosen while this one was loading
      old = list.sort((x, y) => (x.points === y.points ? x.name.localeCompare(y.name) : y.points > x.points ? 1 : -1));
      $('#again-how').textContent = `${kind === 't' ? `The groups are only a suggestion, from points: ${POINTS.run} for a run, ${POINTS.wicket} for a wicket, ${POINTS.field} for a catch, stumping or run out.` : 'The groups are only a suggestion, from the old prices.'} You can change every group. Untick who does not play this time.`;
      draw(); if (!old.length) say('This event has no players');
    } catch (e) { say((e as Error).message); }
  });
  form.addEventListener('change', (e) => { const s = e.target as HTMLElement; if (s instanceof HTMLSelectElement) s.dataset.own = '1'; else groups(); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const names = newNames(old);
    if (await add(ticked().map((i) => ({ name: names[i], grp: group(i).value, role: old[i].role.slice(0, 40) })), button)) draw(); else groups();
  });
}
