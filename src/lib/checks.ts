// Things an organiser can easily overlook. They are only warnings: nothing is blocked. No database here, so the tests can check it.
import type { Match } from './fixtures.ts';
import type { Ball } from './scoring.ts';
type Side = { id: number; name: string; members: { name: string }[] };
const plain = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Who batted or bowled in this match and is no longer ticked: right for a substitute, otherwise a mistake. */
export const leftOut = (played: Ball[], ticked: number[], members: { id: number; name: string }[]) => members.filter((p) => !ticked.includes(p.id) && played.some((b) => b.striker === p.id || b.non_striker === p.id || b.bowler === p.id)).map((p) => p.name);

/** `players`: the auction the teams came from; `instead_of` is the player who was replaced there. */
export function checks(sides: Side[], matches: Match[], players: { name: string; instead_of?: string | null }[] = []): string[] {
  const list: string[] = [], name = (id: number) => sides.find((s) => s.id === id)?.name ?? '', starts = new Map<string, Match>(), teams = new Map<string, { name: string; side: string }>();
  for (const m of matches) {
    if (!m.at || !m.venue || (m.status !== 'scheduled' && m.status !== 'live')) continue;
    const key = Date.parse(m.at) + plain(m.venue), x = starts.get(key);
    if (x) list.push(`${name(x.side1)} v ${name(x.side2)} and ${name(m.side1)} v ${name(m.side2)} start at the same time on the same ground (${m.venue}). Change one of them.`);
    else starts.set(key, m);
  }
  for (const s of sides) for (const p of s.members) {
    const x = teams.get(plain(p.name));
    if (x && x.side !== s.name) list.push(`${p.name} is in ${x.side} and in ${s.name}. Remove one. If they are two people, add a surname.`);
    else teams.set(plain(p.name), { name: p.name, side: s.name });
  }
  for (const p of players) {
    const old = p.instead_of && teams.get(plain(p.instead_of));
    if (old && !teams.has(plain(p.name))) list.push(`In the auction ${p.name} came in place of ${old.name}. ${old.side} still has the old name here: add ${p.name} to the team, and remove ${old.name} if they have not played.`);
  }
  return list.length > 6 ? [...list.slice(0, 5), `And ${list.length - 5} more like these.`] : list;
}
