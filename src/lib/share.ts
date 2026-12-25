// Messages for WhatsApp (*stars* make bold text there). The organiser sends them; the app sends nothing by itself.
import { result, score, STAGES, type Match, type Row } from './fixtures.ts';
type Data = { tournament: { name: string; groups: number; wickets: number }; sides: { id: number; name: string }[]; matches: Match[]; table: Row[] };

const india = (at: string, o: Intl.DateTimeFormatOptions) => new Date(at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...o });
const day = (at: string | null) => at ? india(at, { weekday: 'long', day: 'numeric', month: 'long' }) : 'Date not fixed';
const time = (at: string | null) => at ? india(at, { hour: 'numeric', minute: '2-digit' }) : '';
const name = (d: Data) => (id: number) => d.sides.find((s) => s.id === id)?.name ?? '';
const vs = (d: Data, m: Match) => `${name(d)(m.side1)} v ${name(d)(m.side2)}${m.stage === 'group' ? '' : ` (${STAGES[m.stage]})`}`;

export function scheduleText(d: Data, link: string) {
  let last = '';
  const lines = d.matches.filter((m) => m.status === 'scheduled').sort((a, b) => (a.at ?? '9').localeCompare(b.at ?? '9')).flatMap((m) => {
    const head = day(m.at), line = `${[time(m.at), vs(d, m)].filter(Boolean).join(' - ')}${m.venue ? `, ${m.venue}` : ''}`;
    if (head === last) return [line];
    last = head;
    return ['', `*${head}*`, line];
  });
  return [`*${d.tournament.name}: matches*`, ...lines, '', link].join('\n');
}

export function resultsText(d: Data, link: string) {
  const done = d.matches.filter((m) => m.status === 'done' || m.status === 'no_result'), groups = [...new Set(d.table.map((r) => r.grp))];
  const table = !d.tournament.only_score && d.matches.some((m) => m.stage === 'group') ? groups.flatMap((g) => ['', `*Points table${groups.length > 1 ? `, Group ${g}` : ''}*`,
    ...d.table.filter((r) => r.grp === g).map((r, i) => `${i + 1}. ${r.name}: ${r.pts} points (${r.nrr > 0 ? '+' : ''}${r.nrr.toFixed(3)})`)]) : [];
  return [`*${d.tournament.name}: results*`, ...done.flatMap((m) => ['', vs(d, m), [score(m.r1, m.w1, m.b1), score(m.r2, m.w2, m.b2)].filter(Boolean).join(' - '), `*${result(m, name(d), d.tournament.wickets)}*`].filter((x, i) => x || !i)), ...table, '', link].join('\n');
}

export const reminderText = (d: Data, m: Match, link: string) => [`*${d.tournament.name}: reminder*`, vs(d, m), [day(m.at), time(m.at)].filter(Boolean).join(', '), m.venue, '', link].filter((x) => x !== null).join('\n');
export const newsText = (d: Data, n: { side_id: number | null; body: string }, link: string) => [`*${d.tournament.name}${n.side_id ? `, for ${name(d)(n.side_id)}` : ''}*`, n.body, '', link].join('\n');
