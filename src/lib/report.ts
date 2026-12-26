// The totals of every player in one event, from the balls of its matches. No database here, so the tests can check it.
import { overs, result, STAGES, type Match, type Row } from './fixtures.ts';
import { innings, rate, type Ball } from './scoring.ts';
import type { Sheet } from './xlsx';

type Side = { id: number; name: string; captain: string | null; members: { id: number; name: string; role: string | null }[] };
export type Event = { tournament: { name: string; place: string | null; starts_on: string | null; ends_on: string | null; overs: number; wickets: number; only_score?: boolean }; sides: Side[]; matches: Match[]; table: Row[] };
export type Balls = Record<string, Ball[]>;
export type Total = { id: number; name: string; team: string; role: string; matches: number; bats: number; runs: number; faced: number; fours: number; sixes: number; outs: number; high: number; bowled: number; maidens: number; given: number; wickets: number; best: [number, number] | null; catches: number; stumped: number; runouts: number };

export function totals(e: Event, all: Balls): Total[] {
  const list = new Map<number, Total>(e.sides.flatMap((s) => s.members.map((p) => [p.id, { id: p.id, name: p.name, team: s.name, role: p.role ?? '', matches: 0, bats: 0, runs: 0, faced: 0, fours: 0, sixes: 0, outs: 0, high: 0, bowled: 0, maidens: 0, given: 0, wickets: 0, best: null, catches: 0, stumped: 0, runouts: 0 }])));
  for (const m of e.matches) {
    const balls = all[m.id];
    if (!balls?.length) continue;                                    // only the totals were typed: nothing is known about the players
    for (const id of m.players) { const p = list.get(id); if (p) p.matches++; }
    for (const n of [1, 2]) {
      const i = innings(balls, n);
      for (const b of i.batters) { const p = list.get(b.id)!; p.bats++; p.runs += b.runs; p.faced += b.balls; p.fours += b.fours; p.sixes += b.sixes; if (b.out) p.outs++; p.high = Math.max(p.high, b.runs); }
      for (const b of i.bowlers) {
        const p = list.get(b.id)!; p.bowled += b.balls; p.maidens += b.maidens; p.given += b.runs; p.wickets += b.wickets;
        if (!p.best || b.wickets > p.best[0] || (b.wickets === p.best[0] && b.runs < p.best[1])) p.best = [b.wickets, b.runs];
      }
      for (const b of i.balls) { const p = b.fielder ? list.get(b.fielder) : null; if (p) { if (b.wicket === 'caught') p.catches++; if (b.wicket === 'stumped') p.stumped++; if (b.wicket === 'runout') p.runouts++; } }
    }
  }
  return [...list.values()];
}
const name = (a: Total, b: Total) => a.name.localeCompare(b.name);
export const batting = (l: Total[]) => l.filter((p) => p.bats).sort((a, b) => b.runs - a.runs || a.faced - b.faced || name(a, b));
export const bowling = (l: Total[]) => l.filter((p) => p.best).sort((a, b) => b.wickets - a.wickets || a.given / (a.bowled || 1) - b.given / (b.bowled || 1) || name(a, b));
export const fielding = (l: Total[]) => { const n = (p: Total) => p.catches + p.stumped + p.runouts; return l.filter(n).sort((a, b) => n(b) - n(a) || name(a, b)); };
export const average = (runs: number, n: number) => n ? (runs / n).toFixed(1) : '-';
export const champion = (e: Event) => { const f = e.matches.find((m) => m.stage === 'final' && m.winner); return f ? e.sides.find((s) => s.id === f.winner)!.name : ''; };

const num = (s: string) => s === '-' ? null : Number(s);
/** The Excel file: one sheet for each question. */
export function sheets(e: Event, all: Balls): Sheet[] {
  const t = e.tournament, side = (id: number) => e.sides.find((s) => s.id === id)!.name, l = totals(e, all), done = batting(l), rest = l.filter((p) => !p.bats);
  const time = (at: string | null) => at ? new Date(Date.parse(at) + 5.5 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') : '';
  return [
    { name: 'Players', rows: [['Player', 'Team', 'Role', 'Matches', 'Innings', 'Runs', 'Balls', 'Highest', 'Average', 'Strike rate', '4s', '6s', 'Overs', 'Maidens', 'Runs given', 'Wickets', 'Best bowling', 'Economy', 'Catches', 'Stumpings', 'Run outs'],
      ...[...done, ...rest].map((p) => [p.name, p.team, p.role, p.matches, p.bats, p.runs, p.faced, p.bats ? p.high : null, num(average(p.runs, p.outs)), num(rate(p.runs, p.faced, 100)), p.fours, p.sixes, Number(overs(p.bowled)), p.maidens, p.given, p.wickets, p.best ? `${p.best[0]} for ${p.best[1]}` : '', num(rate(p.given, p.bowled, 6)), p.catches, p.stumped, p.runouts])] },
    { name: 'Results', rows: [['Match', 'Date (India)', 'Ground', 'Team 1', 'Runs', 'Wickets', 'Overs', 'Team 2', 'Runs', 'Wickets', 'Overs', 'Result', 'Player of the match', 'Note'],
      ...e.matches.map((m) => [t.only_score ? 'Match' : STAGES[m.stage], time(m.at), m.venue, side(m.side1), m.r1, m.w1, m.b1 === null ? null : Number(overs(m.b1)), side(m.side2), m.r2, m.w2, m.b2 === null ? null : Number(overs(m.b2)), m.status === 'done' || m.status === 'no_result' ? result(m, side, t.wickets) : m.status === 'live' ? 'Live' : 'Not played', m.best, m.note])] },
    ...(t.only_score || !e.table.length ? [] : [{ name: 'Points table', rows: [['Group', 'Team', 'Played', 'Won', 'Lost', 'Tied', 'No result', 'Net run rate', 'Points'], ...e.table.map((r) => [r.grp, r.name, r.played, r.won, r.lost, r.tied, r.none, Number(r.nrr.toFixed(3)), r.pts])] }]),
    { name: 'Teams', rows: [['Team', 'Captain', 'Player', 'Role'], ...e.sides.flatMap((s) => s.members.map((p) => [s.name, s.captain, p.name, p.role]))] },
    { name: 'Event', rows: [['Event', t.name], ['First day', t.starts_on], ['Last day', t.ends_on], ['Place', t.place], ['Overs for each team', t.overs], ['Champions', champion(e)], ['Matches scored ball by ball', Object.keys(all).length]] },
  ];
}
