// Scorecards from the list of balls. No database here, so the tests can check every rule.
export type Ball = { id: number; innings: number; striker: number; non_striker: number | null; bowler: number; bat: number; kind: '' | 'wide' | 'noball' | 'bye' | 'legbye'; extra: number; wicket: string | null; out_id: number | null; fielder: number | null };
export type Batter = { id: number; runs: number; balls: number; fours: number; sixes: number; out: Ball | null };
export type Bowler = { id: number; balls: number; maidens: number; runs: number; wickets: number };
export type Crease = { striker: number | null; non_striker: number | null; bowler: number | null };

const legal = (b: Ball) => b.kind !== 'wide' && b.kind !== 'noball';
/** What the bowler gave away: everything except byes and leg byes. */
const given = (b: Ball) => b.bat + (legal(b) ? 0 : b.extra);

export function innings(all: Ball[], n: number) {
  const balls = all.filter((b) => b.innings === n), bat = new Map<number, Batter>(), bowl = new Map<number, Bowler>(), overs: Ball[][] = [[]];
  const extras = { wide: 0, noball: 0, bye: 0, legbye: 0 }, fall: { id: number; runs: number; wickets: number; balls: number }[] = [];
  let runs = 0, wickets = 0, count = 0;
  const batter = (id: number) => bat.get(id) ?? bat.set(id, { id, runs: 0, balls: 0, fours: 0, sixes: 0, out: null }).get(id)!;
  for (const b of balls) {
    const s = batter(b.striker), w = bowl.get(b.bowler) ?? bowl.set(b.bowler, { id: b.bowler, balls: 0, maidens: 0, runs: 0, wickets: 0 }).get(b.bowler)!;
    if (b.non_striker !== null) batter(b.non_striker);
    runs += b.bat + b.extra; s.runs += b.bat; w.runs += given(b);
    if (b.bat === 4) s.fours++;
    if (b.bat === 6) s.sixes++;
    if (b.kind) extras[b.kind] += b.extra;
    if (b.kind !== 'wide') s.balls++;                                   // a no ball counts as faced, a wide does not
    if (legal(b)) { count++; w.balls++; }
    if (b.wicket) { wickets++; batter(b.out_id!).out = b; if (b.wicket !== 'runout') w.wickets++; fall.push({ id: b.out_id!, runs, wickets, balls: count }); }
    const over = overs.at(-1)!; over.push(b);
    if (legal(b) && count % 6 === 0) {
      if (over.every((x) => x.bowler === b.bowler && given(x) === 0)) w.maidens++;
      overs.push([]);
    }
  }
  if (!overs.at(-1)!.length) overs.pop();
  return { balls, runs, wickets, count, extras, fall, overs, batters: [...bat.values()], bowlers: [...bowl.values()] };
}

/** Who stands where after the last ball. null = somebody new must be chosen. */
export function crease(all: Ball[], n: number): Crease {
  const { balls, count } = innings(all, n), b = balls.at(-1);
  if (!b) return { striker: null, non_striker: null, bowler: null };
  const ran = b.kind === 'wide' ? b.extra - 1 : b.kind === 'bye' || b.kind === 'legbye' ? b.extra : b.bat, ends = legal(b) && count % 6 === 0;
  const stay = (id: number | null) => id === b.out_id ? null : id;
  let two = [stay(b.striker), stay(b.non_striker)];
  if ((ran % 2 === 1) !== ends) two = [two[1], two[0]];
  return { striker: two[0], non_striker: two[1], bowler: ends ? null : b.bowler };
}

/** Why the innings is over, or ''. */
export function over(all: Ball[], n: number, maxOvers: number, maxWickets: number) {
  const i = innings(all, n);
  return n === 2 && i.runs > innings(all, 1).runs ? 'Target reached' : i.wickets >= maxWickets ? 'All out' : i.count >= maxOvers * 6 ? 'All overs bowled' : '';
}

/** One ball in short: 4, W, 2wd, 1nb, 1b, 2lb. */
export const short = (b: Ball) => {
  const runs = b.kind === 'noball' ? `${b.bat + b.extra}nb` : b.kind ? `${b.extra}${{ wide: 'wd', bye: 'b', legbye: 'lb' }[b.kind]}` : String(b.bat);
  return b.wicket ? (runs === '0' ? 'W' : 'W+' + runs) : runs;
};
export const rate = (runs: number, balls: number, per: number) => balls ? ((runs * per) / balls).toFixed(per === 100 ? 0 : 2) : '-';

export function howOut(x: Batter, name: (id: number) => string) {
  const b = x.out;
  if (!b) return 'not out';
  const by = `b ${name(b.bowler)}`, f = b.fielder ? name(b.fielder) : '';
  return ({ bowled: by, lbw: `lbw ${by}`, hitwicket: `hit wicket ${by}`, caught: b.fielder === b.bowler ? `c & ${by}` : f ? `c ${f} ${by}` : `caught ${by}`, stumped: f ? `st ${f} ${by}` : `stumped ${by}`, runout: f ? `run out (${f})` : 'run out' } as Record<string, string>)[b.wicket!];
}
