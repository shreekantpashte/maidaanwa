// Search in the help texts: works with half sentences, small spelling mistakes and other words for the same thing.
export type Topic = { id: number; area: string; section: string; q: string; a: string; words: string };
const SMALL = new Set('a an the is are was be to of in on at for and or but my our your we i it he she they his her their this that these those with from by as do does did can could should will would how what when where who why if then than now not no have has had get got want need please after before one some any there here so me us you them about into out up use'.split(' '));
const split = (s: string) => s.toLowerCase().normalize('NFC').match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const stem = (w: string) => w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w;

/** At most one letter different, missing, extra or swapped with its neighbour. */
export function near(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let j = 0; while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j)) j++;
  const x = a.length - i - j, y = b.length - i - j;
  return (x <= 1 && y <= 1) || (x === 2 && y === 2 && a[i] === b[i + 1] && a[i + 1] === b[i]);
}
const match = (w: string, t: string) => w === t ? 1 : w.length >= 4 && t.length >= 4 && (t.startsWith(w) || w.startsWith(t)) ? .8 : w.length >= 5 && t.length >= 5 && near(w, t) ? .6 : 0;

/** Best answers first. Rare words count more than words that are in every answer. */
export function search(topics: Topic[], query: string, max = 6): Topic[] {
  const words = [...new Set(split(query).filter((w) => !SMALL.has(w)).map(stem))];
  if (!words.length) return [];
  const docs = topics.map((t) => [[5, t.q], [4, t.words], [1, t.section], [1, t.a]].map(([n, s]) => [n, [...new Set(split(String(s)).map(stem))]] as [number, string[]]));
  const hits = words.map((w) => docs.map((d) => Math.max(...d.map(([n, list]) => n * list.reduce((m, t) => Math.max(m, match(w, t)), 0)))));
  const rare = hits.map((h) => Math.log(1 + topics.length / (1 + h.filter((x) => x >= 2).length)));
  const score = topics.map((t, i) => ({ t, s: hits.reduce((sum, h, k) => sum + h[i] * rare[k], 0) })).sort((a, b) => b.s - a.s);
  const best = score[0]?.s ?? 0;
  return best < 1.5 ? [] : score.filter((x) => x.s >= best * .45).slice(0, max).map((x) => x.t);
}
