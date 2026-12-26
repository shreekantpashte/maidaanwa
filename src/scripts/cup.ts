// Shows a tournament: used by the public page and by the organiser's page.
import { result, score, shorter, STAGES, type Match, type Row } from '../lib/fixtures';
import { call } from '../lib/supabase';
import { $, esc, ist, set } from './room';

export type Side = { id: number; name: string; captain: string | null; grp: string; members: { id: number; name: string; role: string | null }[] };
export type News = { id: number; side_id: number | null; at: string; body: string };
export type Cup = { role: 'owner' | 'admin' | 'scorer' | null; tournament: { code: string; name: string; place: string | null; about: string | null; starts_on: string | null; ends_on: string | null; status: string; groups: number; overs: number; wickets: number; pts_win: number; pts_tie: number; auction: string | null; only_score?: boolean; demo?: boolean; listed?: boolean | null }; sides: Side[]; matches: Match[]; table: Row[]; news: News[] };
type Pics = { tournament: string | null; sides: Record<string, string>; members: Record<string, string> };
export const STATUS: Record<string, string> = { draft: 'Draft', upcoming: 'Upcoming', live: 'Live', completed: 'Completed' };

let pics: Pics = { tournament: null, sides: {}, members: {} };
export const loadPics = async (code: string) => { pics = await call<Pics | null>('tournament_pics', { p_code: code }) ?? pics; };
const img = (src: string | null | undefined, cls: string) => src ? `<img class="pic ${cls}" src="${src}" alt="" />` : '';
export const sidePic = (id: number) => img(pics.sides[id], 'teams');
export const nameIn = (c: Cup) => (id: number) => c.sides.find((s) => s.id === id)?.name ?? '';
export const when = (at: string | null) => at ? ist(at, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'Time not fixed';
const day = (d: string) => ist(d + 'T12:00:00+05:30', { day: 'numeric', month: 'long', year: 'numeric' });
export const stageOf = (c: Cup, m: Match) => m.stage === 'group' && c.tournament.groups > 1 ? 'Group ' + c.sides.find((s) => s.id === m.side1)?.grp : STAGES[m.stage];

/** One match: who, when, where, score and result. */
export function matchHtml(c: Cup, m: Match) {
  const name = nameIn(c), line = (id: number, s: string) => `<p class="ms${m.winner === id ? ' won' : ''}">${sidePic(id)}<span class="grow">${esc(name(id))}</span><b class="num">${s}</b></p>`;
  return `<p class="muted mh">${m.status === 'live' ? '<b class="livetag">LIVE</b> ' : ''}${c.tournament.only_score ? '' : esc(stageOf(c, m)) + ' · '}${esc(when(m.at))}${m.venue ? ' · ' + esc(m.venue) : ''}${shorter(m) ? ' · ' + shorter(m) : ''}</p>
    ${line(m.side1, score(m.r1, m.w1, m.b1))}${line(m.side2, score(m.r2, m.w2, m.b2))}
    ${m.status === 'done' || m.status === 'no_result' ? `<p class="mr">${esc(result(m, name, c.tournament.wickets))}</p>` : ''}${m.best ? `<p class="muted mh">Player of the match: ${esc(m.best)}</p>` : ''}${m.note ? `<p class="muted mh">${esc(m.note)}</p>` : ''}`;
}

/** Toss, umpires, playing teams and every result ever saved. */
export function moreHtml(c: Cup, m: Match) {
  const name = nameIn(c), xi = (id: number) => c.sides.find((s) => s.id === id)?.members.filter((p) => m.players.includes(p.id)).map((p) => esc(p.name)).join(', ');
  const toss = m.toss_winner ? `${esc(name(m.toss_winner))} won the toss and chose to ${m.toss_winner === m.bat_first ? 'bat' : 'bowl'}` : '';
  return `${m.balls ? `<a class="btn btn-ghost btn-sm" href="/scorecard/?t=${esc(c.tournament.code)}&m=${m.id}">Full scorecard</a>` : ''}${toss ? `<p class="muted mh">${toss}</p>` : ''}${m.umpires ? `<p class="muted mh">Umpires: ${esc(m.umpires)}</p>` : ''}
    ${m.players.length ? `<details><summary>Playing teams</summary>${[m.side1, m.side2].map((id) => `<p class="mh"><b>${esc(name(id))}:</b> ${xi(id) || 'not given yet'}</p>`).join('')}</details>` : ''}
    ${m.changes.length > 1 ? `<details><summary>Result changed ${m.changes.length - 1} time${m.changes.length === 2 ? '' : 's'}</summary>${m.changes.map((x) => { const n = x.now as Match; return `<p class="mh"><b>${esc(when(x.at))}, ${x.by === 'scorer' ? 'scorer' : 'organiser'}:</b> ${n.status === 'scheduled' ? 'result removed' : n.walkover ? 'walkover' : [score(n.r1, n.w1, n.b1), score(n.r2, n.w2, n.b2)].filter(Boolean).join(' and ') || 'no result'}</p>`; }).join('')}</details>` : ''}`;
}

export function tableHtml(c: Cup) {
  const groups = [...new Set(c.table.map((r) => r.grp))];
  return groups.map((g) => `${groups.length > 1 ? `<h3>Group ${g}</h3>` : ''}<div class="card panel scroll" tabindex="0" role="group" aria-label="Points table${groups.length > 1 ? ' Group ' + g : ''}"><table class="calc num"><thead><tr><th scope="col">Team</th>${[['P', 'Played'], ['W', 'Won'], ['L', 'Lost'], ['T', 'Tied'], ['NR', 'No result'], ['NRR', 'Net Run Rate'], ['Pts', 'Points']].map(([a, b]) => `<th scope="col"><abbr title="${b}">${a}</abbr></th>`).join('')}</tr></thead><tbody>
    ${c.table.filter((r) => r.grp === g).map((r) => `<tr><th scope="row">${sidePic(r.id)}${esc(r.name)}</th><td>${r.played}</td><td>${r.won}</td><td>${r.lost}</td><td>${r.tied}</td><td>${r.none}</td><td>${r.nrr > 0 ? '+' : ''}${r.nrr.toFixed(3)}</td><td><b>${r.pts}</b></td></tr>`).join('')}</tbody></table></div>`).join('')
    + `<p class="muted">Win ${c.tournament.pts_win}, tie or no result ${c.tournament.pts_tie}. Equal points: the better Net Run Rate is higher, then more wins.</p>`;
}

export const squadHtml = (s: Side) => s.members.map((m) => `<li>${img(pics.members[m.id], 'players')}<span class="grow">${esc(m.name)}</span><span class="muted">${esc(m.role)}</span></li>`).join('');

export const newsHtml = (c: Cup, n: News) => `<span class="grow" style="flex-basis:14rem"><span class="muted">${esc(when(n.at))}${n.side_id ? ` · for ${esc(nameIn(c)(n.side_id))}` : ''}</span><br /><span class="pre">${esc(n.body)}</span></span>`;

/** The public page. */
export function drawCup(c: Cup) {
  const t = c.tournament, final = c.matches.find((m) => m.stage === 'final' && m.winner), list = (ms: Match[]) => ms.map((m) => `<article class="card panel match">${matchHtml(c, m)}${moreHtml(c, m)}</article>`).join('');
  document.title = document.title.replace(/^[^—]*/, t.name + ' ');
  $('#name').textContent = t.name;
  set('#logo', img(pics.tournament, 'cuplogo'));
  $('#facts').textContent = [STATUS[t.status], t.starts_on ? day(t.starts_on) + (t.ends_on && t.ends_on !== t.starts_on ? ' to ' + day(t.ends_on) : '') : '', t.place, `${c.sides.length} teams`, `${t.overs} overs`].filter(Boolean).join(' · ');
  $('#about').textContent = t.about ?? '';
  set('#champion', final ? `<div class="stage"><div><p class="k">Champions</p><p class="who">${esc(nameIn(c)(final.winner!))}</p></div></div>` : '');
  const items = c.news.map((n) => `<li>${newsHtml(c, n)}</li>`);
  set('#news', items.length ? `<h2>Announcements</h2><ul class="list">${items.slice(0, 3).join('')}</ul>${items.length > 3 ? `<details><summary>Older announcements</summary><ul class="list">${items.slice(3).join('')}</ul></details>` : ''}` : '');
  const live = c.matches.filter((m) => m.status === 'live'), next = c.matches.filter((m) => m.status === 'scheduled'), over = c.matches.filter((m) => m.status === 'done' || m.status === 'no_result').reverse();
  set('#matches', [['Live now', live], ['Next matches', next], ['Results', over]].map(([h, ms]) => (ms as Match[]).length ? `<h2>${h}</h2><div class="matches">${list(ms as Match[])}</div>` : '').join('') || '<h2>Matches</h2><p class="muted">The fixtures are not ready yet.</p>');
  set('#points', t.groups && !t.only_score && c.matches.some((m) => m.stage === 'group') ? `<h2>Points table</h2>${tableHtml(c)}` : '');
  set('#squads', c.sides.length ? `<h2>Teams</h2><div class="teams">${c.sides.map((s) => `<article class="card team"><h3>${sidePic(s.id)}${esc(s.name)}</h3>${s.captain ? `<span class="muted">Captain: ${esc(s.captain)}</span>` : ''}${s.members.length ? `<details><summary>${s.members.length} players</summary><ul>${squadHtml(s)}</ul></details>` : ''}</article>`).join('')}</div>` : '');
  const a = $<HTMLAnchorElement>('#auction'); a.hidden = !t.auction; if (t.auction) a.href = `/live/?a=${t.auction}`;
}
