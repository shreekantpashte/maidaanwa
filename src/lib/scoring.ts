// Scorecards from the list of balls. No database here, so the tests can check every rule.
export type Ball = { id: number; innings: number; striker: number; non_striker: number | null; bowler: number; bat: number; kind: '' | 'wide' | 'noball' | 'bye' | 'legbye' | 'nbbye' | 'nblegbye' | 'retire' | 'end'; extra: number; wicket: string | null; out_id: number | null; fielder: number | null };
export type Batter = { id: number; runs: number; balls: number; fours: number; sixes: number; out: Ball | null; hurt: boolean };
export type Bowler = { id: number; balls: number; maidens: number; runs: number; wickets: number };
export type Crease = { striker: number | null; non_striker: number | null; bowler: number | null };

const legal = (b: Ball) => b.kind === '' || b.kind === 'bye' || b.kind === 'legbye';
export const isNoBall = (b: Pick<Ball, 'kind'>) => b.kind.startsWith('n');
/** What the bowler gave away: runs of the bat, wides and the no ball itself. Never byes and leg byes, also not on a no ball. */
const given = (b: Ball) => b.bat + (b.kind === 'wide' ? b.extra : isNoBall(b) ? 1 : 0);
/** How often the batters crossed: a wide or no ball itself is not a run between the wickets. */
const ran = (b: Ball) => b.bat + b.extra - (b.kind === 'wide' || isNoBall(b) ? 1 : 0);
/** Not a wicket of the bowler. */
const OWN = ['runout', 'obstruct', 'retired'];

export function innings(all: Ball[], n: number) {
  const balls = all.filter((b) => b.innings === n), bat = new Map<number, Batter>(), bowl = new Map<number, Bowler>(), overs: Ball[][] = [[]];
  const extras = { wide: 0, noball: 0, bye: 0, legbye: 0 }, fall: { id: number; runs: number; wickets: number; balls: number }[] = [];
  let runs = 0, wickets = 0, count = 0;
  const batter = (id: number) => bat.get(id) ?? bat.set(id, { id, runs: 0, balls: 0, fours: 0, sixes: 0, out: null, hurt: false }).get(id)!;
  for (const b of balls) {
    if (b.kind === 'end') continue;
    for (const id of [b.striker, b.non_striker]) if (id !== null) batter(id).hurt = false;        // back at the wicket
    if (b.kind === 'retire') {
      const last = overs.at(-1)!.length || overs.length === 1 ? overs.at(-1)! : overs.at(-2)!;
      last.push(b);
      if (b.wicket === 'hurt') batter(b.out_id!).hurt = true; else { wickets++; batter(b.out_id!).out = b; fall.push({ id: b.out_id!, runs, wickets, balls: count }); }
      continue;
    }
    const s = batter(b.striker), w = bowl.get(b.bowler) ?? bowl.set(b.bowler, { id: b.bowler, balls: 0, maidens: 0, runs: 0, wickets: 0 }).get(b.bowler)!;
    runs += b.bat + b.extra; s.runs += b.bat; w.runs += given(b);
    if (b.bat === 4) s.fours++;
    if (b.bat === 6) s.sixes++;
    if (isNoBall(b)) { extras.noball++; if (b.kind === 'nbbye') extras.bye += ran(b); if (b.kind === 'nblegbye') extras.legbye += ran(b); }
    else if (b.kind) extras[b.kind as 'wide' | 'bye' | 'legbye'] += b.extra;
    if (b.kind !== 'wide') s.balls++;                                   // a no ball counts as faced, a wide does not
    if (legal(b)) { count++; w.balls++; }
    if (b.wicket) { wickets++; batter(b.out_id!).out = b; if (!OWN.includes(b.wicket)) w.wickets++; fall.push({ id: b.out_id!, runs, wickets, balls: count }); }
    const over = overs.at(-1)!; over.push(b);
    if (legal(b) && count % 6 === 0) {
      if (over.every((x) => x.kind === 'retire' || (x.bowler === b.bowler && given(x) === 0))) w.maidens++;
      overs.push([]);
    }
  }
  if (!overs.at(-1)!.length) overs.pop();
  return { balls, runs, wickets, count, extras, fall, overs, batters: [...bat.values()], bowlers: [...bowl.values()] };
}

/** Who stands where after the last ball. null = somebody new must be chosen. */
export function crease(all: Ball[], n: number): Crease {
  let at: Crease = { striker: null, non_striker: null, bowler: null }, count = 0, ends = false;
  for (const b of all) {
    if (b.innings !== n || b.kind === 'end') continue;
    const stay = (id: number | null) => id === b.out_id ? null : id, event = b.kind === 'retire';
    if (!event) { if (legal(b)) count++; ends = legal(b) && count % 6 === 0; }
    const cross = !event && (ran(b) % 2 === 1) !== ends, [x, y] = [stay(b.striker), stay(b.non_striker)];
    at = { striker: cross ? y : x, non_striker: cross ? x : y, bowler: ends ? null : b.bowler };
  }
  return at;
}
/** After a no ball, until a ball that is not a wide or no ball. */
export function freeHit(all: Ball[], n: number) {
  const b = all.findLast((x) => x.innings === n && x.kind !== 'retire' && x.kind !== 'wide');
  return !!b && isNoBall(b);
}

/** Why the innings is over, or ''. */
export function over(all: Ball[], n: number, maxOvers: number, maxWickets: number, left = 99, target = innings(all, 1).runs + 1) {
  const i = innings(all, n);
  return n === 2 && i.runs >= target ? 'Target reached' : i.balls.some((b) => b.kind === 'end') ? 'Innings ended' : i.wickets >= maxWickets || !left ? 'All out' : i.count >= maxOvers * 6 ? 'All overs bowled' : '';
}

/** One ball in short: 4, W, 2wd, 1nb, 1b, 2lb. */
export const short = (b: Ball) => {
  if (b.kind === 'retire') return 'Ret';
  const runs = b.kind === 'nbbye' || b.kind === 'nblegbye' ? `nb+${ran(b)}${b.kind === 'nbbye' ? 'b' : 'lb'}` : b.kind === 'noball' ? `${b.bat + b.extra}nb` : b.kind ? `${b.extra}${{ wide: 'wd', bye: 'b', legbye: 'lb' }[b.kind as 'wide' | 'bye' | 'legbye']}` : String(b.bat);
  return b.wicket ? (runs === '0' ? 'W' : 'W+' + runs) : runs;
};
export const rate = (runs: number, balls: number, per: number) => balls ? ((runs * per) / balls).toFixed(per === 100 ? 0 : 2) : '-';

export function howOut(x: Batter, name: (id: number) => string, sub: (id: number) => boolean = () => false) {
  const b = x.out;
  if (!b) return x.hurt ? 'retired hurt' : 'not out';
  const by = `b ${name(b.bowler)}`, f = b.fielder ? sub(b.fielder) ? `sub (${name(b.fielder)})` : name(b.fielder) : '';
  return ({ bowled: by, lbw: `lbw ${by}`, hitwicket: `hit wicket ${by}`, caught: b.fielder === b.bowler ? `c & ${by}` : f ? `c ${f} ${by}` : `caught ${by}`, stumped: f ? `st ${f} ${by}` : `stumped ${by}`, retired: 'retired out', obstruct: 'obstructing the field', runout: f ? `run out (${f})` : 'run out' } as Record<string, string>)[b.wicket!];
}
