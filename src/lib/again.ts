// Players of an old event for a new auction: what they did, and a suggested group. No database here, so the tests can check it.
import { rate } from './scoring.ts';
import type { Total } from './report.ts';

/** `points` only orders the players: the best first. `on` = ticked at the start. */
export type Old = { name: string; team: string; role: string; did: string; points: number; on: boolean };
export const POINTS = { run: 1, wicket: 20, field: 10 };
const some = (n: number, one: string, many = one + 's') => n ? `${n} ${n === 1 ? one : many}` : '';

export const fromTotals = (list: Total[]): Old[] => list.map((p) => {
  const field = p.catches + p.stumped + p.runouts;
  return { name: p.name, team: p.team, role: p.role, on: true, points: p.runs * POINTS.run + p.wickets * POINTS.wicket + field * POINTS.field,
    did: !p.matches && !field ? 'No numbers: did not play a match scored ball by ball' : [some(p.matches, 'match', 'matches'), p.bats ? `${some(p.runs, 'run') || '0 runs'}${p.faced ? ` (strike rate ${rate(p.runs, p.faced, 100)})` : ''}` : '', p.bowled ? `${some(p.wickets, 'wicket') || '0 wickets'} (economy ${rate(p.given, p.bowled, 6)})` : '', some(p.catches, 'catch', 'catches'), some(p.stumped, 'stumping'), some(p.runouts, 'run out')].filter(Boolean).join(' · ') };
});
export const fromAuction = (teams: { id: number; name: string; captain: string }[], players: { name: string; role: string | null; grp: string; team_id: number | null; price: number | null }[], money: (n: number) => string): Old[] => [
  ...players.map((p) => ({ name: p.name, team: teams.find((t) => t.id === p.team_id)?.name ?? '', role: p.role ?? '', on: true, points: p.price ?? 0, did: `Group ${p.grp} · ${p.price ? 'sold for ' + money(p.price) : 'not bought by a bid'}` })),
  ...teams.map((t) => ({ name: t.captain, team: t.name, role: '', on: false, points: Infinity, did: 'Captain last time' })),
];

/** A group number for each player, the best in the first group. Where possible every group can be shared equally by the teams; later groups get the rest. */
export function suggest(points: number[], groups: number, teams: number): number[] {
  const unit = teams > 1 && points.length >= groups * teams ? teams : 1, blocks = Math.floor(points.length / unit), out = new Array<number>(points.length);
  const ends = Array.from({ length: groups }, (_, i) => (Math.floor(blocks / groups) * (i + 1) + Math.max(0, i + 1 - (groups - (blocks % groups)))) * unit);
  points.map((p, i) => [p, i]).sort((a, b) => (b[0] === a[0] ? a[1] - b[1] : b[0] > a[0] ? 1 : -1)).forEach(([, i], place) => { const g = ends.findIndex((e) => place < e); out[i] = g < 0 ? groups - 1 : g; });
  return out;
}

const key = (s: string) => s.trim().toLowerCase();
/** Two players with one name in the same event are two people: their old team is added to the name. */
export const newNames = (list: { name: string; team: string }[]) => list.map((p) => list.filter((x) => key(x.name) === key(p.name)).length > 1 ? `${p.name.trim()} (${p.team})`.slice(0, 60) : p.name);
export const has = (names: string[], name: string) => names.some((x) => key(x) === key(name));
