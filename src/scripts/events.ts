// The public list on the Watch page: events whose organiser switched it on.
import { score } from '../lib/fixtures';
import { call } from '../lib/supabase';
import { $, esc, ist, say, set } from './room';

type Live = { id: number; balls: number; name1: string; name2: string; r1: number | null; w1: number | null; b1: number | null; r2: number | null; w2: number | null; b2: number | null };
type Event = { code: string; kind: 'auction' | 'tournament' | 'score'; name: string; place: string | null; starts: string | null; ends: string | null; at: string | null; state: 'live' | 'upcoming' | 'finished'; teams: number; champion: string | null; matches: Live[] };
const KIND = { auction: 'Player auction', tournament: 'Tournament', score: 'Matches' }, PARTS = { live: 'Live now', upcoming: 'Coming soon', finished: 'Results' };
const day = (d: string) => ist(d + 'T12:00:00+05:30', { day: 'numeric', month: 'short', year: 'numeric' });

const row = (e: Event, admin: boolean) => {
  const url = e.kind === 'auction' ? `/live/?a=${esc(e.code)}` : `/tournament/?t=${esc(e.code)}`;
  const dates = e.at ? ist(e.at, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : e.starts ? day(e.starts) + (e.ends && e.ends !== e.starts ? ' to ' + day(e.ends) : '') : '';
  return `<li class="ev"><span class="grow"><b>${esc(e.name)}</b> <span class="muted">${[KIND[e.kind], dates, e.place, e.teams && `${e.teams} teams`].filter(Boolean).map(esc).join(' · ')}</span>${e.champion ? `<br /><span class="mr">Champions: ${esc(e.champion)}</span>` : ''}
    ${e.state !== 'live' ? '' : e.matches.map((m) => `<br /><span class="livetag">LIVE</span> ${[[m.name1, score(m.r1, m.w1, m.b1)], [m.name2, score(m.r2, m.w2, m.b2)]].map((x) => esc(x.filter(Boolean).join(' '))).join(' v ')}`).join('')}</span>
    ${admin ? `<button type="button" class="btn btn-ghost btn-sm" data-out="${esc(e.code)}" aria-label="Take ${esc(e.name)} out of the list">Take out</button>` : ''}<a class="btn btn-ghost btn-sm go" href="${url}" aria-label="${e.state === 'live' ? 'Watch' : 'Open'} ${esc(e.name)}">${e.state === 'live' ? 'Watch' : 'Open'}</a></li>`;
};

export function openEvents() {
  const box = $('#events');
  const load = async () => {
    try {
      const { admin, events } = await call<{ admin: boolean; events: Event[] }>('public_events');
      say(null);
      set('#events', (Object.keys(PARTS) as Event['state'][]).map((k) => { const list = events.filter((e) => e.state === k); return list.length ? `<h2>${PARTS[k]}</h2><ul class="list">${list.map((e) => row(e, admin)).join('')}</ul>` : ''; }).join('')
        || '<h2>Events</h2><p class="muted">No event is in the public list now. If you have a link, it always works.</p>');
    } catch (e) { say((e as Error).message); }
  };
  box.addEventListener('click', async (e) => {
    const code = (e.target as HTMLElement).dataset.out;
    if (!code || !confirm('Take this event out of the public list? The organiser cannot put it back.')) return;
    try { await call('set_listed', { p_code: code, p_on: false }); await load(); } catch (x) { say((x as Error).message); }
  });
  load(); setInterval(() => { if (!document.hidden) load(); }, 30000); document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
}
