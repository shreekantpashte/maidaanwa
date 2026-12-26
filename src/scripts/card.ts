// Draws one match from match_card(): used by the public scorecard and below the scoring buttons.
import { howOut, innings, over, rate, short, type Ball } from '../lib/scoring';
import { overs, result, score, shorter, targetOf, type Match } from '../lib/fixtures';
import { esc } from './room';

export type Card = { role: 'owner' | 'admin' | 'scorer' | null; tournament: { name: string; overs: number; wickets: number; status: string }; match: Match & { balls: number }; sides: { id: number; name: string; members: { id: number; name: string }[] }[]; players: number[]; balls: Ball[] };
export const oversOf = (c: Card) => c.match.overs ?? c.tournament.overs;
/** The runs the second team needs to win. */
export const goal = (c: Card) => targetOf(c.match, innings(c.balls, 1).runs);
export const nameOf = (c: Card) => (id: number | null) => c.sides.flatMap((s) => s.members).find((p) => p.id === id)?.name ?? '';
/** The team that bats in this innings, then the team that bowls. */
export const teams = (c: Card, n: number) => { const first = c.match.bat_first === c.match.side2 ? 1 : 0; return n === 1 ? [c.sides[first], c.sides[1 - first]] : [c.sides[1 - first], c.sides[first]]; };
/** Why this innings is over, or ''. A team with fewer players than the wicket limit is all out when nobody is left. */
export const whyOver = (c: Card, n: number) => {
  const out = c.balls.filter((b) => b.innings === n && b.wicket !== 'hurt').map((b) => b.out_id), left = teams(c, n)[0].members.filter((p) => c.players.includes(p.id) && !out.includes(p.id)).length;
  return over(c.balls, n, oversOf(c), c.tournament.wickets, c.players.length ? left : 99, goal(c));
};
export const ballsHtml = (list: Ball[]) => list.map((b) => `<span class="ball${b.wicket && b.wicket !== 'hurt' ? ' w' : b.bat >= 4 ? ' b' : b.kind ? ' x' : ''}">${short(b)}</span>`).join('');

/** "Reds need 24 runs from 18 balls", the result, or the toss. */
export function lineOf(c: Card) {
  const m = c.match, name = (id: number) => c.sides.find((s) => s.id === id)?.name ?? '', done = result(m, name, c.tournament.wickets);
  if (done) return done;
  const i = innings(c.balls, 2), target = goal(c);
  if (i.balls.length) { const why = whyOver(c, 2); return why || `${teams(c, 2)[0].name} need ${target - i.runs} run${target - i.runs === 1 ? '' : 's'} from ${oversOf(c) * 6 - i.count} balls`; }
  if (whyOver(c, 1)) return `${teams(c, 2)[0].name} need ${target} runs to win from ${oversOf(c)} overs`;
  return m.toss_winner ? `${name(m.toss_winner)} won the toss and chose to ${m.toss_winner === m.bat_first ? 'bat' : 'bowl'}` : '';
}

export function headHtml(c: Card) {
  const row = (n: number) => { const i = innings(c.balls, n); return i.balls.length ? `<p class="sc${n === 2 || !innings(c.balls, 2).balls.length ? ' now' : ''}"><span>${esc(teams(c, n)[0].name)}</span><b class="num">${score(i.runs, i.wickets, i.count)}</b></p>` : ''; };
  return `<div class="stage"><div style="min-width:0;grid-column:1/-1"><p class="k">${c.match.status === 'live' ? c.match.pause ? `Break: ${esc(c.match.pause)}` : whyOver(c, 1) && !c.balls.some((b) => b.innings === 2) ? 'Innings break' : 'Live' : c.match.status === 'scheduled' ? 'Not started' : 'Result'}</p>${c.balls.length ? row(1) + row(2) : `<p class="who" style="font-size:clamp(1.5rem,5vw,2.6rem)">${esc(c.sides[0].name)} v ${esc(c.sides[1].name)}</p>`}<p class="role">${esc(lineOf(c))}</p></div></div>`;
}

const table = (head: string[], rows: string[][]) => `<table class="calc num sheet"><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr><th scope="row">${r[0]}</th>${r.slice(1).map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

export function inningsHtml(c: Card, n: number) {
  const i = innings(c.balls, n), name = nameOf(c), [bats] = teams(c, n), e = i.extras, all = e.wide + e.noball + e.bye + e.legbye;
  if (!i.balls.length) return '';
  const rest = bats.members.filter((p) => c.players.includes(p.id) && !i.batters.some((b) => b.id === p.id));
  return `<section class="card panel inn"><h2>${esc(bats.name)} <span class="num" style="white-space:nowrap">${score(i.runs, i.wickets, i.count)}</span></h2>
    ${table(['Batter', 'R', 'B', '4s', '6s', 'SR'], i.batters.map((b) => [`${esc(name(b.id))}<small class="muted">${esc(howOut(b, name, (id) => !c.players.includes(id)))}</small>`, `<b>${b.runs}</b>`, String(b.balls), String(b.fours), String(b.sixes), rate(b.runs, b.balls, 100)]))}
    <p><b>Extras ${all}</b> <span class="muted">(wides ${e.wide}, no balls ${e.noball}, byes ${e.bye}, leg byes ${e.legbye})</span></p>
    ${rest.length ? `<p class="muted">${c.match.status === 'live' ? 'Still to bat' : 'Did not bat'}: ${rest.map((p) => esc(p.name)).join(', ')}</p>` : ''}
    ${table(['Bowler', 'O', 'M', 'R', 'W', 'Econ'], i.bowlers.map((b) => [esc(name(b.id)), overs(b.balls), String(b.maidens), String(b.runs), `<b>${b.wickets}</b>`, rate(b.runs, b.balls, 6)]))}
    ${i.fall.length ? `<p class="muted"><b>Fall of wickets:</b> ${i.fall.map((f) => `${f.runs}/${f.wickets} (${esc(name(f.id))}, ${overs(f.balls)})`).join(', ')}</p>` : ''}
    <details><summary>Every over</summary>${i.overs.map((o, k) => `<p class="ov"><span class="muted">Over ${k + 1}, ${esc(name(o[0].bowler))}</span><span>${ballsHtml(o)}</span></p>`).join('')}</details></section>`;
}
