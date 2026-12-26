// The scorer's phone. Every press is one ball; the database adds it up and refuses impossible ones.
// shortcut: needs internet for each ball. If grounds without signal become common, keep the balls on the phone and send them later.
import { crease, freeHit, innings, isNoBall, type Ball, type Crease } from '../lib/scoring';
import { call, sb } from '../lib/supabase';
import { overs as inOvers, score } from '../lib/fixtures';
import { ballsHtml, headHtml, inningsHtml, lineOf, goal, nameOf, oversOf, teams, whyOver, type Card } from './card';
import { $, esc, review, reviewTeam, reviewWarn, say, set } from './room';

const q = new URLSearchParams(location.search), code = q.get('t'), id = Number(q.get('m'));
let c: Card, inn = 1, kind: Ball['kind'] = '', sending = false, seen: number | null | undefined, at: Crease;
const last = () => c.balls.at(-1)?.id ?? null, option = (v: number | string, text: string, on = false, off = false) => `<option value="${v}"${on ? ' selected' : ''}${off ? ' disabled' : ''}>${esc(text)}</option>`;

async function load() {
  const x = await call<Card | null>('match_card', { p_code: code, p_match: id });
  if (!x) throw new Error('This match was not found.');
  if (!x.role) throw new Error('This match is not yours. Ask the organiser for a scorer link.');
  c = x;
  if (c.balls.some((b) => b.innings === 2)) inn = 2; else if (!c.balls.length) inn = 1;
  if (seen !== last()) { seen = last(); at = stand(inn); setKind(''); $('#wicket').hidden = true; }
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

/** Who stands where now. A player who was replaced in the team must be chosen again. */
function stand(n: number): Crease { const x = crease(c.balls, n), here = (id: number | null) => id !== null && c.players.includes(id) ? id : null; return { striker: here(x.striker), non_striker: here(x.non_striker), bowler: here(x.bowler) }; }
/** Who may bat: in the team and not out. A hurt batter may come back, but nobody has to wait for that. */
const canBat = () => { const out = c.balls.filter((b) => b.innings === inn && b.wicket !== 'hurt').map((b) => b.out_id); return teams(c, inn)[0].members.filter((p) => c.players.includes(p.id) && !out.includes(p.id)); };
const hurt = () => innings(c.balls, inn).batters.filter((b) => b.hurt).map((b) => b.id);
const alone = () => { const away = hurt(); return canBat().filter((p) => !away.includes(p.id) || p.id === at.striker || p.id === at.non_striker).length === 1; };
const batting = () => at.striker !== null && (at.non_striker !== null || alone());
const ready = () => batting() && at.bowler !== null;

function draw() {
  const m = c.match, closed = m.status === 'done' || m.status === 'no_result', i = innings(c.balls, inn), why = whyOver(c, inn);
  const setup = !closed && !c.balls.length && (!m.bat_first || !c.players.length);
  $('#name').textContent = `${c.sides[0].name} v ${c.sides[1].name}`;
  $<HTMLAnchorElement>('#back').href = $<HTMLAnchorElement>('#team').href = '/organiser/tournament/?t=' + encodeURIComponent(code!);
  set('#head', setup ? '' : headHtml(c));
  $('#toss').hidden = !setup; if (setup) tossForm();
  $('#play').hidden = setup || closed; $('#pad').hidden = $('#who').hidden = $('#leave').hidden = !!why; if (why) $('#wicket').hidden = true;
  $('#more').hidden = setup; $('#end').hidden = closed || !i.balls.length || !!why; $('#end').textContent = inn === 1 ? 'End this innings now' : 'End the match now';
  $('#wipe').hidden = closed || c.role === 'scorer' || !c.balls.length;
  $<HTMLButtonElement>('#undo').disabled = sending || !c.balls.length;
  $<HTMLSelectElement>('#pause').value = m.pause ?? ''; $('#pausebox').hidden = $('#rain').hidden = closed;
  if (!$('#rain').contains(document.activeElement)) { $<HTMLInputElement>('#rain [name=overs]').value = String(oversOf(c)); $<HTMLInputElement>('#rain [name=target]').value = String(m.target ?? ''); }
  $<HTMLInputElement>('#rain [name=overs]').max = String(c.tournament.overs);
  set('#cards', [2, 1].map((n) => inningsHtml(c, n)).join(''));
  if (setup || closed) return ending(closed ? 'done' : '');
  // the last batter bats alone
  if (at.striker === null && at.non_striker !== null && alone()) at = { ...at, striker: at.non_striker, non_striker: null };
  const now = i.overs.at(-1), full = i.count > 0 && crease(c.balls, inn).bowler === null;
  $('#over').innerHTML = now ? `<span class="muted">${full ? 'Last over' : 'This over'}</span> ${ballsHtml(now)}${freeHit(c.balls, inn) ? ' <b>Free hit, if you play this rule</b>' : ''}` : '<span class="muted">Choose the two batters and the bowler, then press the runs of each ball.</span>';
  const bats = canBat(), before = full ? now!.map((b) => b.bowler) : [], away = hurt();
  const bat = (id: number | null) => { const b = i.batters.find((x) => x.id === id); return b ? `${b.runs} (${b.balls})` : ''; }, bowl = i.bowlers.find((x) => x.id === at.bowler);
  const pick = (k: keyof Crease, label: string, info: string, options: string) => `<label class="${at[k] === null ? 'need' : ''}"><span>${label}<b class="num">${info}</b></span><select data-at="${k}">${option('', 'Choose', at[k] === null)}${options}</select></label>`;
  set('#who', pick('striker', 'Facing', bat(at.striker), bats.map((p) => option(p.id, p.name + (away.includes(p.id) ? ' (hurt)' : ''), p.id === at.striker, p.id === at.non_striker)).join(''))
    + (bats.length > 1 ? pick('non_striker', 'Other end', bat(at.non_striker), bats.map((p) => option(p.id, p.name + (away.includes(p.id) ? ' (hurt)' : ''), p.id === at.non_striker, p.id === at.striker)).join('')) : '<p class="muted">The last batter bats alone. Not in your rules? Press End this innings under More.</p>')
    + pick('bowler', 'Bowler', bowl ? `${inOvers(bowl.balls)}-${bowl.maidens}-${bowl.runs}-${bowl.wickets}` : '', teams(c, inn)[1].members.filter((p) => c.players.includes(p.id)).map((p) => { const done = i.bowlers.find((x) => x.id === p.id)?.balls; return option(p.id, p.name + (done && p.id !== at.bowler ? ` (${inOvers(done)} ov)` : ''), p.id === at.bowler, before.includes(p.id)); }).join(''))
    + `<button type="button" class="btn btn-ghost btn-sm" id="swap"${bats.length > 1 ? '' : ' hidden'}>Change ends</button>`);
  const off = sending || !ready();
  document.querySelectorAll<HTMLButtonElement>('#pad button').forEach((b) => { b.disabled = off || (b.dataset.run === '0' && by()); });
  $<HTMLButtonElement>('#leave').disabled = sending || !batting() || (at.bowler === null && !i.balls.length);
  $<HTMLButtonElement>('#wicket button')?.toggleAttribute('disabled', $('#wicket').dataset.leave ? sending : off);
  ending(why);
}

const by = () => kind.endsWith('bye') ? kind.replace('nb', '') : '';
/** No ball can go together with bye or leg bye; every other pair replaces the first. '' clears. */
function setKind(k: string) {
  const nb = isNoBall({ kind }), b = by(), on = k === 'noball' ? !nb : nb && k !== 'wide' && k !== '', rest = k === 'noball' ? b : k === b || k === 'wide' || !k ? '' : k;
  kind = (k === 'wide' && kind !== 'wide' ? 'wide' : on ? rest ? 'nb' + rest : 'noball' : rest) as Ball['kind'];
  document.querySelectorAll<HTMLElement>('[data-kind]').forEach((x) => { const y = x.dataset.kind, sel = y === kind || (y === 'noball' && isNoBall({ kind })) || y === by(); x.setAttribute('aria-pressed', String(sel)); x.classList.toggle('btn-primary', sel); x.classList.toggle('btn-ghost', !sel); });
  const end = by() === 'bye' ? 'b' : by() ? 'lb' : '';
  document.querySelectorAll<HTMLElement>('[data-run]').forEach((x) => { const n = Number(x.dataset.run); x.textContent = kind === 'wide' ? n ? `Wd+${n}` : 'Wd' : isNoBall({ kind }) ? n ? `Nb+${n}${end}` : 'Nb' : `${n}${end}`; x.classList.toggle('long', kind !== ''); });
}
/** n = runs from the bat, or the runs taken on an extra. */
const send = (n: number, more: Partial<Ball> = {}) => {
  const k = n === 0 && by() ? isNoBall({ kind }) ? 'noball' : '' : kind;
  return act('score_ball', { p_after: last(), p: { innings: inn, ...at, kind: k, bat: k === '' || k === 'noball' ? n : 0, extra: k === 'wide' || k.startsWith('nb') ? 1 + n : k === 'noball' ? 1 : k ? n : 0, ...more } });
};

function tossForm() {
  const f = $<HTMLFormElement>('#toss');
  if (f.innerHTML) return;
  const few = c.sides.filter((s) => s.members.length < 2);
  if (few.length) { f.innerHTML = `<p>${few.map((s) => esc(s.name)).join(' and ')} need at least 2 players in the squad. ${c.role === 'scorer' ? 'Ask the organiser to add them.' : `<a href="/organiser/tournament/?t=${esc(code)}">Add players</a>`}</p>`; return; }
  const pick = (k: string, label: string) => `<label>${label}<select name="${k}" required>${option('', 'Choose')}${c.sides.map((s) => option(s.id, s.name)).join('')}</select></label>`;
  f.innerHTML = `<h2 style="margin-top:0">Toss and teams</h2><div class="fields">${pick('toss_winner', 'Toss won by')}${pick('bat_first', 'Bats first')}</div>
    <p style="margin-top:1rem"><b>Who plays</b> <span class="muted">(at most 11 from each team)</span></p><div class="fields" style="align-items:start">${c.sides.map((s) => `<fieldset><legend>${esc(s.name)}</legend>${s.members.map((p, k) => `<label class="tick"><input type="checkbox" name="p" value="${p.id}"${(c.players.length ? c.players.includes(p.id) : k < 11) ? ' checked' : ''} /> ${esc(p.name)}</label>`).join('')}</fieldset>`).join('')}</div>
    <p class="muted" id="few"></p><button class="btn btn-primary" style="margin-top:1rem;width:100%">Start scoring</button>`;
  const warn = () => { const p = new FormData(f).getAll('p').map(Number), w = c.tournament.wickets; $('#few').textContent = c.sides.map((s) => ({ s, n: s.members.filter((x) => p.includes(x.id)).length })).filter((x) => x.n <= w).map((x) => `${x.s.name}: ${x.n} players, but all out is at ${w} wickets. The last batter will bat alone.`).join(' '); };
  f.addEventListener('change', warn); warn();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = new FormData(f), p = d.getAll('p').map(Number);
    if (c.sides.some((s) => s.members.filter((x) => p.includes(x.id)).length < 2)) return say('Choose at least 2 players from each team');
    const side = (k: string) => c.sides.find((s) => s.id === Number(d.get(k)))!.name, plays = c.sides.map((s) => s.members.filter((x) => p.includes(x.id)));
    if (!await review('Check your details', `<p class="muted">The team that bats first cannot change after the first ball.</p>${reviewWarn([plays[0].length !== plays[1].length && `The teams are not equal: ${plays[0].length} and ${plays[1].length} players.`, $('#few').textContent || false])}
      <p>${oversOf(c)} overs for each team, all out at ${c.tournament.wickets} wickets.<br><b>${esc(side('toss_winner'))}</b> won the toss. <b>${esc(side('bat_first'))}</b> bat first.</p>${c.sides.map((s, i) => reviewTeam(s.name, null, plays[i].map((x) => x.name))).join('')}`, 'Start scoring')) return;
    if (await act('set_lineup', { p_members: p })) await act('save_match', { p: { toss_winner: Number(d.get('toss_winner')), bat_first: Number(d.get('bat_first')) } });
  });
}

/** The box after an innings or a match. */
function ending(why: string) {
  const box = $('#next'), t = c.tournament, m = c.match, i = innings(c.balls, 1), j = innings(c.balls, 2), short = goal(c) - 1 - j.runs, level = !short;
  box.hidden = !why;
  if (!why) return;
  if (why === 'done') set('#next', `<h2 style="margin-top:0">${esc(lineOf(c))}</h2><p class="muted">The result and the points table are saved.</p><div class="row"><a class="btn btn-primary btn-sm" href="/scorecard/?t=${esc(code)}&m=${id}">See the scorecard</a><button type="button" class="btn btn-ghost btn-sm" data-do="open">Correct something</button></div>`);
  else if (inn === 1) set('#next', `<h2 style="margin-top:0">${esc(why)}: ${score(i.runs, i.wickets, i.count)}</h2><p>${esc(teams(c, 2)[0].name)} need <b>${goal(c)}</b> runs to win from ${oversOf(c)} overs.</p><p class="muted">Rain? Set fewer overs or a new target under More first.</p><button type="button" class="btn btn-lime" data-do="second">Start the second innings</button>`);
  else set('#next', `<h2 style="margin-top:0">${esc(why)}</h2>${level && m.stage !== 'group' ? `<label style="margin-bottom:.9rem">The scores are level. Who won the deciding over?<select id="winner">${option('', 'Choose')}${c.sides.map((s) => option(s.id, s.name)).join('')}</select></label>` : `<p>${esc(level ? 'The scores are level: the match is a tie.' : `${teams(c, short < 0 ? 2 : 1)[0].name} won.`)}</p>`}<button type="button" class="btn btn-lime" data-do="finish">Save the result</button>`);
}

/** The form for a wicket, or for a batter who leaves without being out. */
function wicketForm(leave = false) {
  const f = $<HTMLFormElement>('#wicket'), name = nameOf(c), both = [['runout', 'Run out'], ['obstruct', 'Obstructing the field']], ways = leave ? [['hurt', 'Hurt or resting: can bat again later'], ['retired', 'Retired out: cannot bat again']] : kind === 'wide' ? [['stumped', 'Stumped'], ['hitwicket', 'Hit wicket'], ...both] : kind ? both : [['bowled', 'Bowled'], ['caught', 'Caught'], ['lbw', 'LBW'], ['stumped', 'Stumped'], ['hitwicket', 'Hit wicket'], ...both];
  f.dataset.leave = leave ? '1' : '';
  f.innerHTML = `${!leave && !kind && freeHit(c.balls, inn) ? '<p><b>Free hit:</b> usually only a run out counts.</p>' : ''}<div class="fields"><label>How<select name="wicket">${ways.map(([v, l]) => option(v, l)).join('')}</select></label>
    <label data-for="runout obstruct hurt retired">${leave ? 'Who leaves' : 'Who is out'}<select name="out_id">${[at.striker, at.non_striker].filter((x) => x !== null).map((x) => option(x!, name(x))).join('')}</select></label>
    <label data-for="runout obstruct">Runs completed<select name="runs">${[0, 1, 2, 3].map((n) => option(n, String(n))).join('')}</select></label>
    <label data-for="caught stumped runout">Fielder (if you know)<select name="fielder">${option('', 'Not given')}${teams(c, inn)[1].members.map((p) => option(p.id, p.name)).join('')}</select></label></div>
    <div class="row" style="margin-top:.9rem"><button class="btn btn-danger">${leave ? 'Save' : 'Save wicket'}</button><button type="button" class="btn btn-ghost" id="no">Back</button></div>`;
  const show = () => { const way = f.querySelector<HTMLSelectElement>('[name=wicket]')!.value; f.querySelectorAll<HTMLElement>('[data-for]').forEach((e) => { e.hidden = !e.dataset.for!.includes(way); }); };
  f.querySelector('[name=wicket]')!.addEventListener('change', show); show();
  f.hidden = false; f.scrollIntoView({ block: 'nearest' });
}

function listen() {
  $('#pad').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    if (b.dataset.kind) { setKind(b.dataset.kind); $('#wicket').hidden = true; draw(); }
    else if (b.dataset.run) send(Number(b.dataset.run));
    else { wicketForm(); draw(); }
  });
  $('#wicket').addEventListener('click', (e) => { if ((e.target as HTMLElement).id === 'no') $('#wicket').hidden = true; });
  $('#wicket').addEventListener('submit', (e) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget as HTMLFormElement), way = String(d.get('wicket')), run = way === 'runout' || way === 'obstruct', f = Number(d.get('fielder'));
    if (way === 'hurt' || way === 'retired') { act('score_ball', { p_after: last(), p: { innings: inn, ...at, bowler: at.bowler ?? c.balls.at(-1)!.bowler, kind: 'retire', wicket: way, out_id: Number(d.get('out_id')) } }); return; }
    send(run ? Number(d.get('runs')) : 0, { wicket: way, out_id: run ? Number(d.get('out_id')) : at.striker, fielder: f && /caught|stumped|runout/.test(way) ? f : null });
  });
  $('#who').addEventListener('change', (e) => { const s = e.target as HTMLSelectElement; at = { ...at, [s.dataset.at!]: Number(s.value) || null }; $('#wicket').hidden = true; draw(); });
  $('#who').addEventListener('click', (e) => { if ((e.target as HTMLElement).id === 'swap') { at = { ...at, striker: at.non_striker, non_striker: at.striker }; $('#wicket').hidden = true; draw(); } });
  $('#undo').addEventListener('click', () => { if (inn === 2 && c.balls.at(-1)?.innings === 1) { inn = 1; at = stand(1); } act('undo_ball', { p_ball: last() }); });
  $('#end').addEventListener('click', () => { if (!confirm(inn === 1 ? 'End this innings now?' : 'End the match with this score?')) return; if (inn === 2) return finish();
    const { striker, non_striker, bowler } = c.balls.at(-1)!; act('score_ball', { p_after: last(), p: { innings: 1, striker, non_striker, bowler, kind: 'end' } }); });
  $('#leave').addEventListener('click', () => { setKind(''); wicketForm(true); draw(); });
  $('#pause').addEventListener('change', (e) => act('set_break', { p_text: (e.target as HTMLSelectElement).value }));
  $('#rain').addEventListener('submit', async (e) => { e.preventDefault(); const d = new FormData(e.currentTarget as HTMLFormElement); (document.activeElement as HTMLElement)?.blur(); if (await act('save_match', { p: { overs: Number(d.get('overs')), target: Number(d.get('target')) || null } })) say('Saved. Everyone sees it on the scorecard', true); });
  $('#next').addEventListener('click', (e) => { const d = (e.target as HTMLElement).dataset.do; if (d === 'second') second(); if (d === 'finish') finish(); if (d === 'open') act('save_match', { p: { status: 'live' } }); });
  $('#wipe').addEventListener('click', () => { if (confirm('Delete every ball of this match? This cannot be undone.')) act('delete_balls', {}); });
  $('#share').addEventListener('click', async () => { const url = `${location.origin}/scorecard/?t=${code}&m=${id}`; try { await navigator.clipboard.writeText(url); say('Link copied', true); } catch { prompt('Copy this link:', url); } });
}
const second = () => { inn = 2; at = stand(2); draw(); scrollTo(0, 0); };
const finish = () => { const w = document.querySelector<HTMLSelectElement>('#winner'); act('save_match', { p: { status: 'done', ...(w ? { winner: Number(w.value) || null } : {}) } }); };

(async () => {
  const { data: { session } } = await sb.auth.getSession();
  if (!session || !code || !id) { location.href = '/organiser/'; return; }
  await load(); listen();
})().catch((e) => say(e.message));
