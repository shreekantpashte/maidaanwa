// The organiser after the event: totals of every player, the Excel file and the PDFs (made by the browser's own print).
import { BRAND } from '../data/brand';
import { overs } from '../lib/fixtures';
import { average, batting, bowling, champion, fielding, sheets, totals, type Balls } from '../lib/report';
import { rate } from '../lib/scoring';
import { call, sb } from '../lib/supabase';
import { xlsx } from '../lib/xlsx';
import { headHtml, inningsHtml, type Card } from './card';
import { matchHtml, tableHtml, type Cup } from './cup';
import { $, esc, ist, say, set } from './room';

const code = new URLSearchParams(location.search).get('t') ?? '';
const day = (d: string) => ist(d, { day: 'numeric', month: 'long', year: 'numeric' });
const table = (title: string, head: [string, string][], rows: (string | number)[][]) => rows.length ? `<h2>${title}</h2><div class="card panel scroll" tabindex="0" role="group" aria-label="${title}"><table class="calc num totals"><thead><tr><th scope="col">Player</th>${head.map(([a, b]) => `<th scope="col"><abbr title="${b}">${a}</abbr></th>`).join('')}</tr></thead><tbody>${rows.map(([a, ...r]) => `<tr><th scope="row">${a}</th>${r.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';

function playersHtml(c: Cup, balls: Balls) {
  const l = totals(c, balls), who = (p: { name: string; team: string }) => `${esc(p.name)}<small class="muted">${esc(p.team)}</small>`;
  return table('Batting', [['M', 'Matches'], ['Runs', 'Runs'], ['Balls', 'Balls faced'], ['Best', 'Highest score'], ['Avg', 'Average: runs for each time out'], ['SR', 'Strike rate: runs for 100 balls'], ['4s', 'Fours'], ['6s', 'Sixes']], batting(l).map((p) => [who(p), p.matches, `<b>${p.runs}</b>`, p.faced, p.high, average(p.runs, p.outs), rate(p.runs, p.faced, 100), p.fours, p.sixes]))
    + table('Bowling', [['M', 'Matches'], ['Wkts', 'Wickets'], ['Overs', 'Overs'], ['Runs', 'Runs given'], ['Econ', 'Economy: runs for each over'], ['Best', 'Best bowling: wickets for runs'], ['Mdn', 'Maiden overs']], bowling(l).map((p) => [who(p), p.matches, `<b>${p.wickets}</b>`, overs(p.bowled), p.given, rate(p.given, p.bowled, 6), `${p.best![0]}/${p.best![1]}`, p.maidens]))
    + table('Fielding', [['Catches', 'Catches'], ['Stumpings', 'Stumpings'], ['Run outs', 'Run outs']], fielding(l).map((p) => [who(p), p.catches, p.stumped, p.runouts]));
}

async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session || !code) { location.href = '/organiser/'; return; }
  const [r, c] = await Promise.all([call<{ until: string | null; open: boolean; balls: Balls }>('event_records', { p_code: code }), call<Cup>('tournament_state', { p_code: code })]);
  const t = c.tournament, played = c.matches.filter((m) => r.balls[m.id]), typed = c.matches.filter((m) => m.r1 !== null && !r.balls[m.id]).length, final = champion(c);
  const card = (id: number): Card => { const m = c.matches.find((x) => x.id === id)!; return { role: c.role, tournament: t, match: m as Card['match'], sides: [m.side1, m.side2].map((s) => c.sides.find((x) => x.id === s)!), players: m.players, balls: r.balls[id] }; };
  const title = (id: number) => card(id).sides.map((s) => s.name).join(' v ');
  $<HTMLAnchorElement>('#back').href = `/organiser/tournament/?t=${encodeURIComponent(code)}`;
  $('#name').textContent = t.name; $('#report').hidden = false; $('#files').hidden = !r.open;
  $('#until').textContent = !r.open ? `Downloads closed on ${day(r.until!)}, 1 year after the last result. Everything can still be read here and on the public page.` : r.until ? `You can download until ${day(r.until)}: 1 year after the last saved result.` : 'You can download at any time until 1 year after the last saved result.';
  set('#players', (playersHtml(c, r.balls) || '<h2>Players</h2><p class="muted">The report of the players appears after the first match that is scored ball by ball.</p>') + (typed ? `<p class="muted">${typed} match${typed === 1 ? ' has' : 'es have'} only a typed score, so ${typed === 1 ? 'it is' : 'they are'} not in these numbers. Only matches scored ball by ball count here.</p>` : ''));
  set('#cards', played.length ? `<h2>Scorecards</h2><ul class="list">${played.map((m) => `<li><span class="grow" style="flex-basis:12rem"><b>${esc(title(m.id))}</b>${m.at ? ` <span class="muted">${esc(day(m.at))}</span>` : ''}</span><a class="btn btn-ghost btn-sm" href="/scorecard/?t=${esc(code)}&m=${m.id}" aria-label="Open the scorecard ${esc(title(m.id))}">Open</a>${r.open ? `<button type="button" class="btn btn-ghost btn-sm" data-pdf="${m.id}" aria-label="PDF of ${esc(title(m.id))}">PDF</button>` : ''}</li>`).join('')}</ul>` : '');

  $('#excel').addEventListener('click', () => {
    const a = document.createElement('a'), url = URL.createObjectURL(xlsx(sheets(c, r.balls)));
    a.href = url; a.download = `${t.name.replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'event'}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
  });
  $('#report').addEventListener('click', (e) => {
    const id = (e.target as HTMLElement).dataset.pdf;
    if (!id) return;
    const one = id === 'all' ? null : card(Number(id)), dates = [t.starts_on, t.ends_on !== t.starts_on && t.ends_on].filter(Boolean).map((d) => day(d + 'T12:00:00+05:30')).join(' to ');
    const body = one ? headHtml(one) + inningsHtml(one, 1) + inningsHtml(one, 2)
      : (final ? `<div class="stage"><div><p class="k">Champions</p><p class="who">${esc(final)}</p></div></div>` : '') + (t.groups && !t.only_score && c.matches.some((m) => m.stage === 'group') ? `<h2>Points table</h2>${tableHtml(c)}` : '')
        + `<h2>Matches</h2>${c.matches.map((m) => `<article class="card panel match">${matchHtml(c, m)}</article>`).join('')}` + playersHtml(c, r.balls);
    set('#sheet', `<h1>${esc(t.name)}</h1><p class="muted">${esc([one ? one.match.at && day(one.match.at) : dates, one ? one.match.venue ?? t.place : t.place, `${one?.match.overs ?? t.overs} overs`].filter(Boolean).join(' · '))}</p>${body}<p class="muted">Made with ${BRAND}</p>`);
    document.title = one ? `${title(Number(id))} ${t.name}` : `${t.name} result`;           // the name of the PDF
    document.body.classList.add('pdf'); print();
  });
}
start().catch((e) => say((e as Error).message));
