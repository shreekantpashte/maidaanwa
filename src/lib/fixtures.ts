// Who plays whom, and how scores are written. No database here, so the tests can check every size.
export type Row = { id: number; name: string; grp: string; played: number; won: number; lost: number; tied: number; none: number; nrr: number; pts: number };
export type Match = { id: number; stage: string; side1: number; side2: number; at: string | null; venue: string | null; status: string; toss_winner: number | null; bat_first: number | null; umpires: string | null; players: number[]; changes: { at: string; by: string; now: Partial<Match> }[]; r1: number | null; w1: number | null; b1: number | null; r2: number | null; w2: number | null; b2: number | null; winner: number | null; best: string | null; note: string | null; balls?: number; pause?: string | null; overs?: number | null; target?: number | null; walkover?: boolean };
type Pair = [number, number];
export const STAGES: Record<string, string> = { group: 'League', quarter: 'Quarter-final', semi: 'Semi-final', q1: 'Qualifier 1', elim: 'Eliminator', q2: 'Qualifier 2', third: 'Third place', final: 'Final' };

/** Everybody plays everybody once. The first team stays, the others move one place each round; an odd team rests. */
export function roundRobin(ids: number[]): Pair[][] {
  const list: (number | null)[] = ids.length % 2 ? [...ids, null] : [...ids], n = list.length, rounds: Pair[][] = [];
  for (let r = 0; r < n - 1; r++) {
    rounds.push(Array.from({ length: n / 2 }, (_, i) => [list[i], list[n - 1 - i]]).filter((p): p is Pair => p[0] !== null && p[1] !== null));
    list.splice(1, 0, list.pop()!);
  }
  return rounds;
}

/** All group matches, round by round, so every group moves forward together. */
export function groupMatches(sides: { id: number; grp: string }[]): Pair[] {
  const groups = [...new Set(sides.map((s) => s.grp))].sort().map((g) => roundRobin(sides.filter((s) => s.grp === g).map((s) => s.id)));
  return Array.from({ length: Math.max(0, ...groups.map((g) => g.length)) }, (_, r) => groups.flatMap((g) => g[r] ?? [])).flat();
}

/** India time for match number i: the same first time every day, then one match after another on one ground. */
export function timeOf(first: string, i: number, perDay: number, minutes: number) {
  const t = Date.parse(first + ':00+05:30') + (Math.floor(i / perDay) * 1440 + (i % perDay) * minutes) * 60000;
  return new Date(t).toISOString();
}

/** The next knockout round from the table or from the last round. `order` is only used for a knockout without groups. */
export function nextRound(groups: number, table: Row[], matches: Match[], order: number[]): { stage: string; pairs: Pair[] } {
  const of = (stage: string) => matches.filter((m) => m.stage === stage).sort((a, b) => a.id - b.id), closed = (m: Match) => m.status === 'done' || m.status === 'no_result';
  const last = ['final', 'semi', 'quarter', 'group'].find((s) => of(s).length);
  if (last === 'final') throw new Error('The final is already in the list');
  if (last && !of(last).every(closed)) throw new Error('Enter the result of every match first');
  const pairUp = (ids: number[]): Pair[] => ids.flatMap((x, i) => (i % 2 ? [] : [[x, ids[i + 1]] as Pair]));
  const name = (n: number) => ({ 2: 'final', 4: 'semi', 8: 'quarter' } as Record<number, string>)[n];
  if (last === 'semi' || last === 'quarter') {
    const w = of(last).map((m) => m.winner!);
    if (!name(w.length)) throw new Error('Add the next match yourself: the number of winners does not make a full round');
    return { stage: name(w.length), pairs: pairUp(w) };
  }
  if (groups === 0) {
    if (!name(order.length)) throw new Error('A knockout needs 2, 4 or 8 teams. Use a league, or add the matches yourself');
    return { stage: name(order.length), pairs: pairUp(order) };
  }
  if (last !== 'group') throw new Error('Make the league fixtures first');
  const top = 'ABCD'.slice(0, groups).split('').map((g) => table.filter((r) => r.grp === g).map((r) => r.id));
  if (groups === 1) return top[0].length >= 4 ? { stage: 'semi', pairs: [[top[0][0], top[0][3]], [top[0][1], top[0][2]]] } : { stage: 'final', pairs: [[top[0][0], top[0][1]]] };
  if (top.some((g) => g.length < 2)) throw new Error('Every group needs at least 2 teams');
  const [a, b, c, d] = top;
  // winners of a group meet the second team of another group; two teams of one group can meet again only in the final
  return groups === 2 ? { stage: 'semi', pairs: [[a[0], b[1]], [b[0], a[1]]] } : { stage: 'quarter', pairs: [[a[0], b[1]], [c[0], d[1]], [b[0], a[1]], [d[0], c[1]]] };
}

/** IPL-style playoffs, one step at a time: Qualifier 1 and Eliminator, then Qualifier 2, then the final. */
export const iplStarted = (matches: Match[]) => matches.some((m) => ['q1', 'elim', 'q2'].includes(m.stage));
export function playoffs(table: Row[], matches: Match[]): { stage: string; side1: number; side2: number }[] {
  const one = (stage: string) => matches.find((m) => m.stage === stage), closed = (m: Match) => m.status === 'done' || m.status === 'no_result', [q1, elim, q2] = ['q1', 'elim', 'q2'].map(one);
  if (one('final')) throw new Error('The final is already in the list');
  if (!matches.filter((m) => m.stage !== 'third').every(closed)) throw new Error('Enter the result of every match first');
  if (!iplStarted(matches)) {
    if (!matches.length) throw new Error('Make the league fixtures first');
    if (table.length < 4) throw new Error('IPL-style playoffs need at least 4 teams');
    const [a, b, c, d] = table.map((r) => r.id);
    return [{ stage: 'q1', side1: a, side2: b }, { stage: 'elim', side1: c, side2: d }];
  }
  if (!q1 || !elim) throw new Error(`Add the ${q1 ? 'Eliminator' : 'Qualifier 1'} yourself first`);
  return q2 ? [{ stage: 'final', side1: q1.winner!, side2: q2.winner! }] : [{ stage: 'q2', side1: q1.winner === q1.side1 ? q1.side2 : q1.side1, side2: elim.winner! }];
}

/** "14.3" overs = 87 balls; null if it is not a number of overs. */
export const balls = (overs: string) => /^\d{1,2}(\.[0-5])?$/.test(overs.trim()) ? Number(overs.trim().split('.')[0]) * 6 + Number(overs.trim().split('.')[1] ?? 0) : null;
export const overs = (b: number | null) => b === null ? '' : b % 6 ? `${Math.floor(b / 6)}.${b % 6}` : String(b / 6);
export const score = (r: number | null, w: number | null, b: number | null) => r === null ? '' : `${r}/${w ?? 0} (${overs(b ?? 0)})`;

/** Runs the team that bats second needs to win: a new target after rain, or one more than the first team. */
export const targetOf = (m: Match, first: number) => m.target ?? first + 1;
/** What is different from the other matches: "10 overs a side", "new target 85". */
export const shorter = (m: Match) => [m.overs && `${m.overs} over${m.overs === 1 ? '' : 's'} a side`, m.target && `new target ${m.target}`].filter(Boolean).join(', ');

/** Runs above (first team won) or below (second team won) a level score. */
const ahead = (m: Match) => { const [first, second] = m.bat_first === m.side2 ? [m.r2!, m.r1!] : [m.r1!, m.r2!]; return targetOf(m, first) - 1 - second; };
/** A finished match with equal scores: a tie, or decided by a super over. */
export const isLevel = (m: Match) => m.status === 'done' && !ahead(m);

export function result(m: Match, name: (id: number) => string, wickets: number) {
  if (m.walkover && m.winner) return `${name(m.winner)} won by walkover`;
  if (m.status === 'no_result') return m.winner ? `No result. ${name(m.winner)} goes through` : 'No result';
  if (m.status !== 'done') return '';
  const short = ahead(m);
  if (!short) return m.winner ? `Scores level. ${name(m.winner)} won the super over` : 'Match tied';
  const by = m.winner === m.bat_first ? [Math.abs(short), 'run'] : [wickets - (m.winner === m.side1 ? m.w1! : m.w2!), 'wicket'];
  return `${name(m.winner!)} won by ${by[0]} ${by[1]}${by[0] === 1 ? '' : 's'}${m.target ? ` (new target ${m.target})` : ''}`;
}
