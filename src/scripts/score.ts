// The scorer's phone. Every press is one ball; the database adds it up and refuses impossible ones.
// shortcut: needs internet for each ball. If grounds without signal become common, keep the balls on the phone and send them later.
import { crease, innings, over, type Ball, type Crease } from '../lib/scoring';
import { call, sb } from '../lib/supabase';
import { overs as inOvers, score } from '../lib/fixtures';
import { ballsHtml, headHtml, inningsHtml, lineOf, nameOf, teams, type Card } from './card';
import { $, esc, say, set } from './room';

const q = new URLSearchParams(location.search), code = q.get('t'), id = Number(q.get('m'));
let c: Card, inn = 1, kind: Ball['kind'] = '', sending = false, seen: number | null | undefined, at: Crease;
const last = () => c.balls.at(-1)?.id ?? null, option = (v: number | string, text: string, on = false, off = false) => `<option value="${v}"${on ? ' selected' : ''}${off ? ' disabled' : ''}>${esc(text)}</option>`;

async function load() {
  const x = await call<Card | null>('match_card', { p_code: code, p_match: id });
  if (!x) throw new Error('This match was not found.');
  if (!x.role) throw new Error('This match is not yours. Ask the organiser for a scorer link.');
  c = x;
  if (c.balls.some((b) => b.innings === 2)) inn = 2; else if (!c.balls.length) inn = 1;
  if (seen !== last()) { seen = last(); at = crease(c.balls, inn); setKind(''); $('#wicket').hidden = true; }
  draw();
}
async function act(fn: string, args: Record<string, unknown>) {
  if (sending) return false;
  sending = true; draw(); say(null);
  let good = true;
  try { await call(fn, { p_code: code, p_match: id, ...args }); } catch (e) { good = false; say((e as Error).message); }
  try { await load(); } catch (e) { say((e as Error).message); }
  sending = false; draw();
  return good;
}

/** Who may bat next: in the team, not out, not at the wicket. */
const canBat = () => { const out = c.balls.filter((b) => b.innings === inn).map((b) => b.out_id); return teams(c, inn)[0].members.filter((p) => c.players.includes(p.id) && !out.includes(p.id)); };
const ready = () => at.striker !== null && at.bowler !== null && (at.non_striker !== null || canBat().length === 1);

function draw() {
  const m = c.match, t = c.tournament, name = nameOf(c), closed = m.status === 'done' || m.status === 'no_result', i = innings(c.balls, inn), why = over(c.balls, inn, t.overs, t.wickets);
  const setup = !closed && !c.balls.length && (!m.bat_first || !c.players.length);
  $('#name').textContent = `${c.sides[0].name} v ${c.sides[1].name}`;
  $<HTMLAnchorElement>('#back').href = '/organiser/tournament/?t=' + encodeURIComponent(code!);
  set('#head', setup ? '' : headHtml(c));
  $('#toss').hidden = !setup; if (setup) tossForm();
  $('#play').hidden = setup || closed; $('#pad').hidden = $('#who').hidden = !!why; if (why) $('#wicket').hidden = true;
  $('#more').hidden = setup; $('#end').hidden = closed || !i.balls.length || !!why; $('#end').textContent = inn === 1 ? 'End this innings now' : 'End the match now';
  $('#wipe').hidden = closed || c.role === 'scorer' || !c.balls.length;
  $<HTMLButtonElement>('#undo').disabled = sending || !c.balls.length;
  set('#cards', [2, 1].map((n) => inningsHtml(c, n)).join(''));
  if (setup || closed) return ending(closed ? 'done' : '');
  // the last batter bats alone
  if (at.striker === null && at.non_striker !== null && canBat().length === 1) at = { ...at, striker: at.non_striker, non_striker: null };
  const now = i.overs.at(-1), full = i.count % 6 === 0 && i.count > 0 && now?.at(-1)?.kind !== 'wide' && now?.at(-1)?.kind !== 'noball';
  $('#over').innerHTML = now ? `<span class="muted">${full ? 'Last over' : 'This over'}</span> ${ballsHtml(now)}` : '<span class="muted">Choose the two batters and the bowler, then press the runs of each ball.</span>';
  const bats = canBat(), before = full ? now!.at(-1)!.bowler : null;
  const bat = (id: number | null) => { const b = i.batters.find((x) => x.id === id); return b ? `${b.runs} (${b.balls})` : ''; }, bowl = i.bowlers.find((x) => x.id === at.bowler);
  const pick = (k: keyof Crease, label: string, info: string, options: string) => `<label class="${at[k] === null ? 'need' : ''}"><span>${label}<b class="num">${info}</b></span><select data-at="${k}">${option('', 'Choose', at[k] === null)}${options}</select></label>`;
  set('#who', pick('striker', 'Facing', bat(at.striker), bats.map((p) => option(p.id, p.name, p.id === at.striker, p.id === at.non_striker)).join(''))
    + (bats.length > 1 ? pick('non_striker', 'Other end', bat(at.non_striker), bats.map((p) => option(p.id, p.name, p.id === at.non_striker, p.id === at.striker)).join('')) : '<p class="muted">The last batter bats alone.</p>')
    + pick('bowler', 'Bowler', bowl ? `${inOvers(bowl.balls)}-${bowl.maidens}-${bowl.runs}-${bowl.wickets}` : '', teams(c, inn)[1].members.filter((p) => c.players.includes(p.id)).map((p) => option(p.id, p.name, p.id === at.bowler, p.id === before)).join(''))
    + `<button type="button" class="btn btn-ghost btn-sm" id="swap"${bats.length > 1 ? '' : ' hidden'}>Change ends</button>`);
  const off = sending || !ready();
  document.querySelectorAll<HTMLButtonElement>('#pad button').forEach((b) => { b.disabled = off || (b.dataset.run === '0' && (kind === 'bye' || kind === 'legbye')); });
  $<HTMLButtonElement>('#wicket button')?.toggleAttribute('disabled', off);
  ending(why);
}

function setKind(k: Ball['kind']) {
  kind = kind === k ? '' : k;
  document.querySelectorAll<HTMLElement>('[data-kind]').forEach((b) => { const on = b.dataset.kind === kind; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('btn-primary', on); b.classList.toggle('btn-ghost', !on); });
  document.querySelectorAll<HTMLElement>('[data-run]').forEach((b) => { const n = Number(b.dataset.run); b.textContent = kind === 'wide' ? n ? `Wd+${n}` : 'Wd' : kind === 'noball' ? n ? `Nb+${n}` : 'Nb' : kind === 'bye' ? `${n}b` : kind === 'legbye' ? `${n}lb` : String(n); });
}
/** n = runs from the bat, or the runs taken on an extra. */
const send = (n: number, more: Partial<Ball> = {}) => {
  const k = n === 0 && (kind === 'bye' || kind === 'legbye') ? '' : kind;
  return act('score_ball', { p_after: last(), p: { innings: inn, ...at, kind: k, bat: k === '' || k === 'noball' ? n : 0, extra: k === 'wide' ? 1 + n : k === 'noball' ? 1 : k ? n : 0, ...more } });
};

function tossForm() {
  const f = $<HTMLFormElement>('#toss');
  if (f.innerHTML) return;
  const few = c.sides.filter((s) => s.members.length < 2);
  if (few.length) { f.innerHTML = `<p>${few.map((s) => esc(s.name)).join(' and ')} need at least 2 players in the squad. ${c.role === 'scorer' ? 'Ask the organiser to add them.' : `<a href="/organiser/tournament/?t=${esc(code)}">Add players</a>`}</p>`; return; }
  const pick = (k: string, label: string) => `<label>${label}<select name="${k}" required>${option('', 'Choose')}${c.sides.map((s) => option(s.id, s.name)).join('')}</select></label>`;
  f.innerHTML = `<h2 style="margin-top:0">Toss and teams</h2><div class="fields">${pick('toss_winner', 'Toss won by')}${pick('bat_first', 'Bats first')}</div>
    <p style="margin-top:1rem"><b>Who plays</b> <span class="muted">(at most 11 from each team)</span></p><div class="fields" style="align-items:start">${c.sides.map((s) => `<fieldset><legend>${esc(s.name)}</legend>${s.members.map((p, k) => `<label class="tick"><input type="checkbox" name="p" value="${p.id}"${(c.players.length ? c.players.includes(p.id) : k < 11) ? ' checked' : ''} /> ${esc(p.name)}</label>`).join('')}</fieldset>`).join('')}</div>
    <button class="btn btn-primary" style="margin-top:1rem;width:100%">Start scoring</button>`;
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = new FormData(f), p = d.getAll('p').map(Number);
    if (c.sides.some((s) => s.members.filter((x) => p.includes(x.id)).length < 2)) return say('Choose at least 2 players from each team');
    if (await act('set_lineup', { p_members: p })) await act('save_match', { p: { toss_winner: Number(d.get('toss_winner')), bat_first: Number(d.get('bat_first')) } });
  });
}

/** The box after an innings or a match. */
function ending(why: string) {
  const box = $('#next'), t = c.tournament, m = c.match, i = innings(c.balls, 1), j = innings(c.balls, 2), level = i.runs === j.runs;
  box.hidden = !why;
  if (!why) return;
  if (why === 'done') set('#next', `<h2 style="margin-top:0">${esc(lineOf(c))}</h2><p class="muted">The result and the points table are saved.</p><div class="row"><a class="btn btn-primary btn-sm" href="/scorecard/?t=${esc(code)}&m=${id}">See the scorecard</a><button type="button" class="btn btn-ghost btn-sm" data-do="open">Correct something</button></div>`);
  else if (inn === 1) set('#next', `<h2 style="margin-top:0">${esc(why)}: ${score(i.runs, i.wickets, i.count)}</h2><p>${esc(teams(c, 2)[0].name)} need <b>${i.runs + 1}</b> runs to win from ${t.overs} overs.</p><button type="button" class="btn btn-lime" data-do="second">Start the second innings</button>`);
  else set('#next', `<h2 style="margin-top:0">${esc(why)}</h2>${level && m.stage !== 'group' ? `<label style="margin-bottom:.9rem">The scores are level. Who won the deciding over?<select id="winner">${option('', 'Choose')}${c.sides.map((s) => option(s.id, s.name)).join('')}</select></label>` : `<p>${esc(level ? 'The scores are level: the match is a tie.' : `${teams(c, j.runs > i.runs ? 2 : 1)[0].name} won.`)}</p>`}<button type="button" class="btn btn-lime" data-do="finish">Save the result</button>`);
}

function wicketForm() {
  const f = $<HTMLFormElement>('#wicket'), name = nameOf(c), ways = kind === 'wide' ? [['stumped', 'Stumped'], ['runout', 'Run out'], ['hitwicket', 'Hit wicket']] : kind ? [['runout', 'Run out']] : [['bowled', 'Bowled'], ['caught', 'Caught'], ['lbw', 'LBW'], ['runout', 'Run out'], ['stumped', 'Stumped'], ['hitwicket', 'Hit wicket']];
  f.innerHTML = `<div class="fields"><label>How<select name="wicket">${ways.map(([v, l]) => option(v, l)).join('')}</select></label>
    <label data-for="runout">Who is out<select name="out_id">${[at.striker, at.non_striker].filter((x) => x !== null).map((x) => option(x!, name(x))).join('')}</select></label>
    <label data-for="runout">Runs completed<select name="runs">${[0, 1, 2, 3].map((n) => option(n, String(n))).join('')}</select></label>
    <label data-for="caught stumped runout">Fielder (if you know)<select name="fielder">${option('', 'Not given')}${teams(c, inn)[1].members.map((p) => option(p.id, p.name)).join('')}</select></label></div>
    <div class="row" style="margin-top:.9rem"><button class="btn btn-danger">Save wicket</button><button type="button" class="btn btn-ghost" id="no">Back</button></div>`;
  const show = () => { const way = f.querySelector<HTMLSelectElement>('[name=wicket]')!.value; f.querySelectorAll<HTMLElement>('[data-for]').forEach((e) => { e.hidden = !e.dataset.for!.includes(way); }); };
  f.querySelector('[name=wicket]')!.addEventListener('change', show); show();
  f.hidden = false; f.scrollIntoView({ block: 'nearest' });
}

function listen() {
  $('#pad').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    if (b.dataset.kind) { setKind(b.dataset.kind as Ball['kind']); $('#wicket').hidden = true; draw(); }
    else if (b.dataset.run) send(Number(b.dataset.run));
    else wicketForm();
  });
  $('#wicket').addEventListener('click', (e) => { if ((e.target as HTMLElement).id === 'no') $('#wicket').hidden = true; });
  $('#wicket').addEventListener('submit', (e) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget as HTMLFormElement), way = String(d.get('wicket')), run = way === 'runout', f = Number(d.get('fielder'));
    send(run ? Number(d.get('runs')) : 0, { wicket: way, out_id: run ? Number(d.get('out_id')) : at.striker, fielder: f && /caught|stumped|runout/.test(way) ? f : null });
  });
  $('#who').addEventListener('change', (e) => { const s = e.target as HTMLSelectElement; at = { ...at, [s.dataset.at!]: Number(s.value) || null }; $('#wicket').hidden = true; draw(); });
  $('#who').addEventListener('click', (e) => { if ((e.target as HTMLElement).id === 'swap') { at = { ...at, striker: at.non_striker, non_striker: at.striker }; $('#wicket').hidden = true; draw(); } });
  $('#undo').addEventListener('click', () => { if (inn === 2 && c.balls.at(-1)?.innings === 1) { inn = 1; at = crease(c.balls, 1); } act('undo_ball', { p_ball: last() }); });
  $('#end').addEventListener('click', () => { if (!confirm(inn === 1 ? 'End this innings? You cannot add balls to it after the second innings starts.' : 'End the match with this score?')) return; inn === 1 ? second() : finish(); });
  $('#next').addEventListener('click', (e) => { const d = (e.target as HTMLElement).dataset.do; if (d === 'second') second(); if (d === 'finish') finish(); if (d === 'open') act('save_match', { p: { status: 'live' } }); });
  $('#wipe').addEventListener('click', () => { if (confirm('Delete every ball of this match? This cannot be undone.')) act('delete_balls', {}); });
  $('#share').addEventListener('click', async () => { const url = `${location.origin}/scorecard/?t=${code}&m=${id}`; try { await navigator.clipboard.writeText(url); say('Link copied', true); } catch { prompt('Copy this link:', url); } });
}
const second = () => { inn = 2; at = crease(c.balls, 2); draw(); scrollTo(0, 0); };
const finish = () => { const w = document.querySelector<HTMLSelectElement>('#winner'); act('save_match', { p: { status: 'done', ...(w ? { winner: Number(w.value) || null } : {}) } }); };

(async () => {
  const { data: { session } } = await sb.auth.getSession();
  if (!session || !code || !id) { location.href = '/organiser/'; return; }
  await load(); listen();
})().catch((e) => say(e.message));
