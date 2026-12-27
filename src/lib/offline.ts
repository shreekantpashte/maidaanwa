// Scoring without internet. The phone keeps the balls it wants and what the database last had, and sends the difference, one step at a time.
// No page and no network here, so the tests can cut the line at every step.
import type { Ball } from './scoring';
import type { Card } from '../scripts/card';

export type Saved = {
  card: Card;                                                                  // as the database last showed it
  want: Ball[];                                                                // as it should be; a ball with an id below 0 is only on this phone
  doing: { add?: Ball; undo?: number } | null;                                 // sent, but no answer yet: it may have arrived or not
  start?: { players: number[]; toss_winner: number; bat_first: number };
  done?: { winner?: number | null };
};
/** Answers with the data, or throws. An error with `refused` is a no from the database; every other one means: try again later. */
export type Api = (fn: string, args?: Record<string, unknown>) => Promise<any>;
/** Another phone changed the score while balls were waiting here. A person must choose. */
export class Conflict extends Error { card: Card; constructor(card: Card) { super('The score was also changed on another phone.'); this.card = card; } }

const KEYS = ['innings', 'striker', 'non_striker', 'bowler', 'bat', 'kind', 'extra', 'wicket', 'out_id', 'fielder'] as const;
export const content = (b: Partial<Ball>) => JSON.stringify(KEYS.map((k) => b[k] ?? { bat: 0, extra: 0, kind: '' }[k as string] ?? null));
export const newBall = (s: Saved, p: Partial<Ball>): Ball => ({ bat: 0, extra: 0, kind: '', wicket: null, out_id: null, fielder: null, ...p, id: Math.min(0, s.doing?.add?.id ?? 0, ...s.want.map((b) => b.id)) - 1 } as Ball);
const ids = (l: Ball[]) => l.map((b) => b.id).join();
const common = (s: Saved) => { let n = 0; while (n < s.want.length && s.want[n].id === s.card.balls[n]?.id) n++; return n; };
/** How many changes are only on this phone. */
export const waiting = (s: Saved) => { const n = common(s); return s.want.length - n + s.card.balls.length - n + (s.start ? 1 : 0) + (s.done ? 1 : 0); };
export const fresh = (card: Card): Saved => ({ card, want: card.balls, doing: null });

/** The match as this phone sees it. */
export const view = (s: Saved): Card => {
  const m = { ...s.card.match, ...(s.start && { toss_winner: s.start.toss_winner, bat_first: s.start.bat_first }) };
  if (ids(s.want) !== ids(s.card.balls)) { m.pause = null; if (m.status === 'scheduled') m.status = 'live'; }
  return { ...s.card, match: m, players: s.start?.players ?? s.card.players, balls: s.want };
};

/** Reads the match again and finds out whether the last step arrived. */
export async function settle(s: Saved, api: Api) {
  const x: Card | null = await api('match_card');
  if (!x) throw Object.assign(new Error('This match was not found.'), { refused: true });
  if (!x.role) throw Object.assign(new Error('Sign in again.'), { login: true });
  const had = s.card.balls, now = x.balls, add = s.doing?.add, last = now.at(-1);
  if (ids(now) === ids(had)) { /* nothing new: the step did not arrive, or it was not a ball */ }
  else if (add && ids(now.slice(0, -1)) === ids(had) && content(last!) === content(add)) s.want = s.want.map((b) => b.id === add.id ? last! : b);
  else if (s.doing?.undo && ids(now) === ids(had.slice(0, -1))) { /* taken away */ }
  else if (!waiting(s)) s.want = now;                                          // only the other phone did something
  else throw new Conflict(x);
  s.card = x; s.doing = null;
}

/** Sends everything that waits, in order. Safe to call again after any error. `keep` stores the state on the phone. */
export async function sendAll(s: Saved, api: Api, keep: () => void) {
  if (s.doing) { await settle(s, api); keep(); }
  while (waiting(s)) {
    const had = s.card.balls, n = common(s), start = s.start, done = s.done;
    if (start) {
      await api('set_lineup', { p_members: start.players }); await api('save_match', { p: { toss_winner: start.toss_winner, bat_first: start.bat_first } });
      await settle(s, api); s.start = undefined;
    } else if (had.length > n || s.want.length > n) {
      s.doing = had.length > n ? { undo: had.at(-1)!.id } : { add: s.want[n] }; keep();
      const { add, undo } = s.doing;
      try { await (add ? api('score_ball', { p_after: had.at(-1)?.id ?? null, p: { ...add, id: undefined } }) : api('undo_ball', { p_ball: undo })); }
      catch (e) {
        if (!(e as { refused?: boolean }).refused) throw e;
        await settle(s, api); keep();                                          // refused because it had arrived before?
        if (ids(s.card.balls) === ids(had)) throw e;
        continue;
      }
      await settle(s, api);
    } else {
      await api('save_match', { p: { status: 'done', ...done } });
      await settle(s, api); if (s.done === done) s.done = undefined;
    }
    keep();
  }
}
