// Keeps one auction on screen: loads it, listens for changes, runs the clock. The database decides; this only shows.
import { sb, call } from '../lib/supabase';
import { rupees, type RuleNumbers } from '../lib/rules';
import { play, soundButton } from './sound';

export type Team = { id: number; name: string; captain: string; ready: boolean; left: number; max: number | null };
export type Player = { id: number; name: string; grp: string; role: string | null; status: string; team_id: number | null; price: number | null; instead_of?: string | null };
export type Lot = { id: number; player_id: number; round: number; base: number; status: string; team_id: number | null; price: number | null; ends_at: string | null; paused_left: number | null; next: number | null };
export type State = { now: string; auction: RuleNumbers & { code: string; name: string; event_at: string | null; status: string; places: number | null; version: number; pics: number; demo?: boolean; listed?: boolean | null; draw_team?: number | null }; cards?: number[]; lot: Lot | null; teams: Team[]; players: Player[] };
type Entry = { id: number; at: string; kind: string; player_id: number | null; team_id: number | null; amount: number | null; by_organiser: boolean; note: string | null };

export const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const chip = (g: string) => `<span class="g g-${esc(g)}">${esc(g)}</span>`;
type Pics = { teams: Record<string, string>; players: Record<string, string> };
let pics: Pics = { teams: {}, players: {} };
export const pic = (kind: keyof Pics, id: number | null, cls = '') => pics[kind][id ?? ''] ? `<img class="pic ${kind} ${cls}" src="${pics[kind][id!]}" alt="" />` : '';
export const say = (msg: string | null, good = false) => { const a = $('#alert'); a.hidden = !msg; a.textContent = msg ?? ''; a.classList.toggle('good', good); };
export const ist = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...o });
/** Redraws only when something changed, so a list is never replaced under someone's finger. */
export const set = (sel: string, html: string) => { const e = $(sel) as HTMLElement & { was?: string }; if (e.was !== html) { e.was = html; e.innerHTML = html; } };

/** The last look before a start that locks things. True only after the tick and the start button. */
export function review(title: string, html: string, go: string): Promise<boolean> {
  const d = document.createElement('dialog'); d.className = 'card pop review'; d.setAttribute('aria-labelledby', 'review-title');
  d.innerHTML = `<form method="dialog"><h2 id="review-title" tabindex="-1" autofocus>${esc(title)}</h2>${html}<label class="tick"><input type="checkbox" required /> I have checked the names. Everything is correct.</label>
    <div class="row"><button class="btn btn-primary" value="yes">${esc(go)}</button><button class="btn btn-ghost" value="no" formnovalidate>Go back and correct</button></div></form>`;
  document.body.append(d); d.showModal();
  return new Promise((done) => d.addEventListener('close', () => { d.remove(); done(d.returnValue === 'yes'); }));
}
/** One team in that last look. */
export const reviewTeam = (name: string, captain: string | null, players: string[]) => `<h3>${esc(name)}${captain ? ` <span class="muted">Captain: ${esc(captain)}</span>` : ''}</h3><p>${players.length ? `<b>${players.length} players:</b> ${esc(players.join(', '))}` : 'No players'}</p>`;
export const reviewWarn = (list: (string | false)[]) => list.filter(Boolean).map((x) => `<p class="practice">${esc(x)}</p>`).join('');
/** What to do next in a demo, with a tick for what is done. */
export const steps = (list: [boolean, string][]) => `<ol class="todo">${list.map(([ok, text]) => `<li${ok ? ' class="ok"' : ''}>${esc(text)}${ok ? '<span class="sr-only"> (done)</span>' : ''}</li>`).join('')}</ol>`;

export function openRoom(code: string, onState: (s: State) => void, watcher = false) {
  let state: State | null = null, log: Entry[] = [], logStatus = '', offset = 0, picsAt = 0, busy = false, again = false, settleAt = 0;

  async function load() {
    if (busy) { again = true; return; }
    busy = true;
    try {
      do {
        again = false;
        const t0 = Date.now();
        const s = await call<State | null>('auction_state', { p_code: code });
        if (!s) { say('This auction was not found. Check the link.'); return; }
        offset = Date.parse(s.now) - (t0 + Date.now()) / 2;       // phone clocks are often wrong; count with the server's
        if (s.auction.status !== logStatus) { log = []; logStatus = s.auction.status; }  // practice was cleared
        for (let part: Entry[]; (part = await call<Entry[]>('auction_log', { p_code: code, p_after: log.at(-1)?.id ?? 0 })).length;) { log.push(...part); if (part.length < 1000) break; }
        if (s.auction.pics !== picsAt) {
          const p = await call<Pics>('auction_pics', { p_code: code });
          for (const k of ['teams', 'players'] as const) for (const [id, data] of Object.entries(p[k])) {
            p[k][id] = URL.createObjectURL(await (await fetch(data)).blob());   // short addresses keep the redraw check fast
          }
          for (const url of [...Object.values(pics.teams), ...Object.values(pics.players)]) setTimeout(() => URL.revokeObjectURL(url), 5000);
          pics = p; picsAt = s.auction.pics;
        }
        if (state) announce(state.lot, s.lot);
        state = s;
        settleAt = 0;
        if ($('#alert').dataset.net) { delete $('#alert').dataset.net; say(null); }
        draw(s);
        onState(s);
      } while (again);
    } catch (e) { say((e as Error).message); $('#alert').dataset.net = '1'; }
    finally { busy = false; }
  }

  function announce(old: Lot | null, l: Lot | null) {
    if (!l || (old?.id === l.id && old.status === l.status && old.price === l.price)) return;
    if (l.status === 'sold' || l.status === 'drawn') play('sold');
    else if (l.status === 'unsold') play('unsold');
    else if (l.status === 'open' && l.price !== null) play('bid');
  }

  function draw(s: State) {
    const { auction: a, lot, teams, players } = s;
    const P = (id: number | null) => players.find((p) => p.id === id), T = (id: number | null) => teams.find((t) => t.id === id)?.name ?? '';
    $('#practice').hidden = a.status !== 'practice';
    if (a.draw) for (const e of document.querySelectorAll<HTMLElement>('[data-draw]')) if (e.textContent !== e.dataset.draw) e.textContent = e.dataset.draw!;
    const p = P(lot?.player_id ?? null);
    const line = (k: string, who: string, role = '', bid = '') => `<p class="k">${k}</p><p class="who">${who}</p>${role ? `<p class="role">${role}</p>` : ''}${bid ? `<p class="bid">${bid}</p>` : ''}`;
    let html: string;
    const cards = s.cards ?? [], turn = a.draw && cards.length ? `${pic('teams', a.draw_team!)}${esc(T(a.draw_team!))}` : '';
    if (a.status === 'finished') html = line(a.draw ? 'Lucky draw complete' : 'Auction complete', 'All teams are ready', `${players.length} players in ${teams.length} teams`);
    else if (turn && (!lot || !p)) html = line('Lucky draw', turn, `Choose a card, Group ${players.filter((x) => x.status === 'waiting').map((x) => x.grp).sort()[0]}`);
    else if (!lot || !p) html = line(a.event_at ? esc(ist(a.event_at, { dateStyle: 'full', timeStyle: 'short' })) : 'Starting soon', esc(a.name), `${teams.length} teams · ${players.length} players · ${a.draw ? 'lucky draw' : `${rupees(a.purse)} per team`}`);
    else {
      const role = `${chip(p.grp)} Group ${p.grp}${p.role ? ' · ' + esc(p.role) : ''}`;
      const top = lot.team_id ? `${pic('teams', lot.team_id)}${esc(T(lot.team_id))} · <b class="num">${rupees(lot.price!)}</b>` : '';
      html = {
        open: () => line(lot.paused_left !== null ? 'Paused' : lot.round === 2 ? 'Unsold player, second chance' : 'Bidding now', esc(p.name), role, top || `Base price <b class="num">${rupees(lot.base)}</b>`),
        sold: () => line('Sold!', esc(p.name), role, top),
        unsold: () => line('Unsold', esc(p.name), role, lot.round === 1 ? 'Comes back at the end' : 'Goes to the final draw'),
        cancelled: () => line('Cancelled', esc(p.name), role, 'This player will come again'),
        drawn: () => a.draw ? line('Card opened', esc(p.name), role, `Joins ${pic('teams', lot.team_id)}${esc(T(lot.team_id))}${turn ? `<br><small>Next to choose: ${turn}</small>` : ''}`) : line('Final draw', esc(p.name), role, `Placed in ${pic('teams', lot.team_id)}${esc(T(lot.team_id))}`),
      }[lot.status]!();
    }
    $('#stage').classList.toggle('sold', lot?.status === 'sold' && a.status !== 'finished');
    set('#st', html);
    set('#face', a.status === 'finished' ? '' : pic('players', p?.id ?? null));
    $('#clock').hidden = lot?.status !== 'open';
    $('#cards').hidden = !cards.length; $('#cards').classList.toggle('many', cards.length > 24);
    set('#cards', cards.map((n) => `<button type="button" data-card="${n}" aria-label="Closed card ${n}" disabled>${n}</button>`).join(''));   // the captain whose turn it is can press them (bid.ts)

    set('#teams', teams.map((t) => {
      const mine = players.filter((x) => x.team_id === t.id);
      return `<article class="card team${turn ? a.draw_team === t.id ? ' top' : '' : lot?.status === 'open' && lot.team_id === t.id ? ' top' : ''}"><h3>${pic('teams', t.id)}${esc(t.name)}</h3><span class="muted">Captain: ${esc(t.captain)}${a.places === null ? (t.ready ? ' · Rules accepted' : ' · Rules not accepted yet') : ''}</span>
        ${a.draw ? '' : `<p class="pts num">${rupees(t.left)} <small class="muted" style="font-size:.9rem">left</small></p><div class="bar"><i style="width:${(t.left / a.purse) * 100}%"></i></div>`}
        ${a.places !== null ? `<span class="muted"${a.draw ? ' style="display:block"' : ''}>${mine.length} of ${a.places} players${t.max !== null ? ` · can bid up to <b>${rupees(t.max)}</b>` : ''}</span>` : ''}
        <ul>${mine.map((x) => `<li>${chip(x.grp)}${pic('players', x.id)}<span class="grow">${esc(x.name)}${x.instead_of ? ` <small class="muted">for ${esc(x.instead_of)}</small>` : ''}</span><b class="num">${a.draw ? '' : x.price === 0 ? 'Draw' : rupees(x.price!)}</b></li>`).join('')}</ul></article>`;
    }).join('') || '<p class="muted">No teams yet.</p>');

    if (watcher) {                                           // guests: every bid for the player on the stage, newest first
      const bids = log.slice(log.findLastIndex((e) => e.kind === 'player') + 1).filter((e) => e.kind === 'bid').reverse();
      set('#bids-now', lot?.status === 'open' ? bids.map((e) => `<span class="chip">${pic('teams', e.team_id)}${esc(T(e.team_id))} <b class="num">${rupees(e.amount!)}</b></span>`).join('') || '<span class="muted">No bid yet</span>' : '');
    }

    const rest = players.filter((x) => x.status !== 'placed' && !(lot?.status === 'open' && x.id === lot.player_id));
    set('#pool', rest.map((x) => `<span class="chip">${chip(x.grp)}${pic('players', x.id)}${esc(x.name)}${x.status === 'waiting' ? '' : ' (unsold)'}</span>`).join('') || '<p class="muted">Nobody left.</p>');

    const words = (e: Entry) => {
      const pl = esc(P(e.player_id)?.name), tm = `<b>${esc(T(e.team_id))}</b>`;
      return ({
        rules: `${tm} accepted the rules`, link: `New link made for ${tm}`, start: a.draw ? 'Lucky draw started, cards shuffled' : 'Auction started', finish: a.draw ? 'Lucky draw complete' : 'Auction complete',
        player: `${pl} comes up. Base price ${rupees(e.amount!)}`, bid: `${tm} bid ${rupees(e.amount!)} for ${pl}${e.by_organiser ? ' <span class="note">(entered by organiser)</span>' : ''}`,
        sold: `SOLD: ${pl} to ${tm} for ${rupees(e.amount!)}`, unsold: `${pl} unsold`, drawn: a.draw ? `${tm} opened card ${e.amount}: ${pl}${e.by_organiser ? ' <span class="note">(opened by organiser)</span>' : ''}` : `Final draw: ${pl} to ${tm}`, pause: 'Paused by organiser', resume: 'Started again', reopen: a.draw ? 'Lucky draw opened again by organiser' : 'Auction opened again by organiser',
        late: `<span class="note">Late player added: ${e.player_id ? `${pl}. Reason: ` : ''}${esc(e.note)}</span>`, out: `<span class="note">Player is not coming: ${esc(e.note)}</span>`, replace: `<span class="note">Player replaced: ${esc(e.note)}</span>`, name: `<span class="note">Name corrected: ${esc(e.note)}</span>`,
        cancel: `<span class="note">Cancelled: ${pl}${e.team_id ? `, ${tm} at ${rupees(e.amount!)}` : ''}. Reason: ${esc(e.note)}</span>`,
      } as Record<string, string>)[e.kind] ?? '';
    };
    set('#record', log.toReversed().map((e) => `<li class="${e.kind}"><time class="num">${ist(e.at, { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</time><span>${words(e)}</span></li>`).join('') || '<li class="muted">Nothing yet.</li>');
  }

  setInterval(() => {
    const l = state?.lot;
    if (!l || l.status !== 'open') return;
    const left = l.paused_left !== null ? Number(l.paused_left) : (Date.parse(l.ends_at!) - Date.now() - offset) / 1000;
    const full = state!.auction.timer * (l.team_id ? 1 : 2), c = $('#clock'), text = String(Math.max(0, Math.ceil(left)));
    if (c.textContent !== text) { c.textContent = text; if (l.paused_left === null && left > 0 && left <= 5) play('tick'); }
    c.style.setProperty('--p', String(Math.max(0, Math.min(100, (left / full) * 100))));
    c.classList.toggle('low', left <= 5);
    if (l.paused_left !== null || left > 0) return;
    // time is over: ask the database to close it. Watchers wait longer, so hundreds of phones don't all ask at once.
    if (!settleAt) settleAt = Date.now() + (watcher ? 2500 + Math.random() * 3000 : 200);
    if (Date.now() >= settleAt) { settleAt = Date.now() + 3000; call('settle', { p_code: code }).then(load, () => {}); }
  }, 200);

  soundButton();
  let live = false, turn = 0;
  sb.channel('auction-' + code).on('broadcast', { event: 'changed' }, () => setTimeout(load, watcher ? Math.random() * 300 : 0)).subscribe((x) => { live = x === 'SUBSCRIBED'; });
  // in case a live message is missed. Watchers with a good live line ask every 20 seconds: the free database plan has a limit on data
  setInterval(() => { if (!document.hidden && (!watcher || !live || ++turn % 4 === 0)) load(); }, watcher ? 5000 : 2000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  load();
  return { load, get state() { return state; } };
}
