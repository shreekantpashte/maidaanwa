// Organiser: one tournament. Every action is a database function that checks the owner.
import { checks, leftOut } from '../lib/checks';
import { balls, groupMatches, iplStarted, isLevel, nextRound, overs, playoffs, timeOf, type Match } from '../lib/fixtures';
import { newsText, reminderText, resultsText, scheduleText } from '../lib/share';
import type { Ball } from '../lib/scoring';
import { picture } from '../lib/pictures';
import { call, sb } from '../lib/supabase';
import { loadPics, matchHtml, moreHtml, nameIn, newsHtml, sidePic, tableHtml, type Cup } from './cup';
import { planNote, showListed } from './account';
import { DEMO } from '../lib/plans';
import { $, esc, review, reviewTeam, reviewWarn, say, set, steps } from './room';

const code = new URLSearchParams(location.search).get('t'), link = `${location.origin}/tournament/?t=${code}`;
type Helper = { id: number; name: string; role: string; joined: boolean; token: string | null };
let c: Cup, bought: { code?: string | null; players: { name: string; instead_of?: string | null }[] } = { players: [] }, filled = false, helpers: Helper[] = [];
const text = (e: unknown) => (e as Error).message;
const local = (iso: string | null) => iso ? new Date(Date.parse(iso) + 5.5 * 3600e3).toISOString().slice(0, 16) : '';   // datetime-local has no time zone: India time
const iso = (v: string) => v ? v + ':00+05:30' : null;
const data = (f: HTMLFormElement) => Object.fromEntries(new FormData(f)) as Record<string, string>;

async function load() {
  const s = await call<Cup | null>('tournament_state', { p_code: code });
  if (!s) throw new Error('This tournament was not found, or it is not yours.');
  c = s;
  if (c.role === 'owner') helpers = await call<Helper[]>('tournament_helpers', { p_code: code });
  const a = c.tournament.auction;                                    // the auction the teams came from: who was replaced there later?
  if (a && a !== bought.code && c.role !== 'scorer') bought = { code: a, players: (await call<{ players: [] } | null>('auction_state', { p_code: a }).catch(() => null))?.players ?? [] };
  draw();
}
/** Run one action with its button locked, then show the new state. */
async function act(b: HTMLButtonElement | null, fn: string, args: Record<string, unknown>, done: string) {
  if (b) b.disabled = true;
  try { await call(fn, { p_code: code, ...args }); await load(); say(done, true); return true; }
  catch (e) { say(text(e)); $('#alert').scrollIntoView({ block: 'center' }); return false; }
  finally { if (b) b.disabled = false; }
}

const option = (v: string | number, label: string, on = false) => `<option value="${v}"${on ? ' selected' : ''}>${esc(label)}</option>`;
function matchForm(m: Match) {
  const name = nameIn(c), two = [m.side1, m.side2], plan = c.role === 'scorer' ? ' disabled' : '', num = (k: string, label: string, v: number | null, max: number) => `<label>${label}<input name="${k}" type="number" inputmode="numeric" min="0" max="${max}" value="${v ?? ''}"${m.balls ? ' readonly' : ''} /></label>`;
  const team = (i: 1 | 2) => `<fieldset><legend>${esc(name(two[i - 1]))}</legend><div class="three">${num('r' + i, 'Runs', m[`r${i}`], 999)}${num('w' + i, 'Wickets', m[`w${i}`], c.tournament.wickets)}<label>Overs<input name="b${i}" inputmode="decimal" placeholder="14.3" value="${overs(m[`b${i}`])}"${m.balls ? ' readonly' : ''} /></label></div></fieldset>`;
  const chosen = m.status === 'no_result' || isLevel(m) ? m.winner : null;      // a winner by runs is not a choice: it must not stay when the score is corrected
  const squads = two.map((id) => c.sides.find((s) => s.id === id)!), names = squads.flatMap((s) => s.members.map((p) => p.name)), star = (n: string) => option(esc(n), n, n === m.best);
  const best = names.length ? `<select name="best">${option('', 'Not chosen')}${m.best && !names.includes(m.best) ? star(m.best) : ''}${squads.map((s) => `<optgroup label="${esc(s.name)}">${s.members.map((p) => star(p.name)).join('')}</optgroup>`).join('')}</select>` : `<input name="best" maxlength="60" value="${esc(m.best)}" />`;
  const ballsRow = `<p class="row"><a class="btn btn-lime btn-sm" href="/organiser/score/?t=${esc(code)}&m=${m.id}">${m.balls ? 'Open ball-by-ball scoring' : 'Score ball by ball'}</a>${m.balls ? '<span class="muted">Runs, wickets and overs come from the balls.</span>' : m.r1 === null ? '<span class="muted">Or type only the totals below.</span>' : ''}</p>`;
  return `${m.balls || (m.status !== 'done' && m.status !== 'no_result') ? ballsRow : ''}<form data-match="${m.id}"><div class="fields">
      <label>Status<select name="status">${[['scheduled', 'Not started'], ['live', 'Live'], ['done', 'Finished'], ['no_result', 'No result (rain)'], ['walkover', 'Walkover (a team did not come)']].map(([k, v]) => option(k, v, (m.walkover ? 'walkover' : m.status) === k)).join('')}</select></label>
      <label>Start (India time)<input name="at" type="datetime-local" value="${local(m.at)}"${plan} /></label><label>Ground<input name="venue" maxlength="100" value="${esc(m.venue)}"${plan} /></label><label>Umpires<input name="umpires" maxlength="100" value="${esc(m.umpires)}"${plan} /></label>
      <label>Toss won by<select name="toss_winner">${option('', 'Not yet')}${two.map((id) => option(id, name(id), m.toss_winner === id)).join('')}</select></label>
      <label>Bats first<select name="bat_first">${two.map((id) => option(id, name(id), m.bat_first === id)).join('')}</select></label></div>
    <div class="fields" style="margin:.9rem 0">${team(1)}${team(2)}</div>
    <div class="fields"><label>${m.stage === 'group' ? 'Only for a super over or walkover: who won' : 'Only if level, no result or walkover: who goes through'}<select name="winner">${option('', 'Not needed')}${two.map((id) => option(id, name(id), chosen === id)).join('')}</select></label>
      <label>Overs for this match<input name="overs" type="number" inputmode="numeric" min="1" max="${c.tournament.overs}" value="${m.overs ?? c.tournament.overs}" /></label><label>New target after rain (if any)<input name="target" type="number" inputmode="numeric" min="1" max="999" value="${m.target ?? ''}" /></label>
      <label>Player of the match${best}</label><label>Note<input name="note" maxlength="200" value="${esc(m.note)}" /></label></div>
    <div class="row" style="margin-top:.9rem"><button class="btn btn-primary btn-sm">Save match</button>${m.status === 'scheduled' && !plan ? `<button type="button" class="btn btn-ghost btn-sm" data-wa="match:${m.id}">Send reminder</button><button type="button" class="btn btn-danger btn-sm" data-rmmatch="${m.id}">Remove match</button>` : ''}</div></form>
    ${two.some((id) => c.sides.find((s) => s.id === id)!.members.length) ? `<form data-lineup="${m.id}"><b>Who plays (at most 11 from each team)</b><div class="fields" style="margin:.6rem 0;align-items:start">${two.map((id) => `<fieldset><legend>${esc(name(id))}</legend>${c.sides.find((s) => s.id === id)!.members.map((p) => `<label class="tick"><input type="checkbox" name="p" value="${p.id}"${m.players.includes(p.id) ? ' checked' : ''} /> ${esc(p.name)}</label>`).join('') || '<span class="muted">No players in the list</span>'}</fieldset>`).join('')}</div><button class="btn btn-ghost btn-sm">Save players</button></form>` : ''}`;
}

function demo() {
  $('#draft').textContent = `Free demo: only you can see it, and it is never published.`; $<HTMLInputElement>('#details [name=overs]').max = String(DEMO.overs); $('#steps').hidden = false;
  $('#copy').hidden = true; $('#public').textContent = 'See it as a guest';
  $<HTMLAnchorElement>('main .back').href = '/organiser/demo/'; $('#details [name=status]').parentElement!.hidden = true;
}
function draw() {
  const t = c.tournament;
  $('#manage').hidden = false;
  document.querySelectorAll<HTMLElement>('[data-plan]').forEach((e) => { e.hidden = c.role === 'scorer'; });
  document.querySelectorAll<HTMLElement>('[data-owner]').forEach((e) => { e.hidden = c.role !== 'owner'; });
  if (c.role === 'scorer') $('#matches-title').textContent = 'Matches: open one to enter toss, players and score';
  set('#helpers', helpers.map((h) => `<li><span class="grow"><b>${esc(h.name)}</b> <span class="muted">${h.role === 'admin' ? 'Co-organiser' : 'Scorer'} · ${h.joined ? 'joined' : 'not joined yet'}</span></span>${h.token ? `<button type="button" class="btn btn-ghost btn-sm" data-invite="${h.token}">Copy link</button>` : ''}<button type="button" class="btn btn-ghost btn-sm" data-rmhelper="${h.id}" aria-label="Remove ${esc(h.name)}">Remove</button></li>`).join('') || '<li class="muted">No helpers yet.</li>');
  $('#name').textContent = t.name;
  showListed(code!, t.demo || c.role !== 'owner' ? undefined : t.listed, t.status === 'draft');
  if (t.demo) set('#steps', `<b>Free demo with your own teams</b>${steps([[c.sides.length > 1, `Add your teams: ${c.sides.length} of 2 to ${DEMO.teams}`], [c.sides.length > 1 && c.sides.every((s) => s.members.length === DEMO.squad), `Add ${DEMO.squad} players to each team: ${c.sides.reduce((n, s) => n + s.members.length, 0)} of ${Math.max(2, c.sides.length) * DEMO.squad}`],
    [c.matches.length > 0, t.only_score ? 'Add a match: press Add one match yourself' : 'Make the league fixtures, or add a match yourself'], [c.matches.some((m) => m.status !== 'scheduled'), `Open the match and press Score ball by ball. Each innings has at most ${DEMO.overs} overs`]])}`);
  document.querySelectorAll<HTMLElement>('[data-full]').forEach((e) => { e.hidden = !!t.only_score; });
  $('#draft').hidden = t.status !== 'draft';
  $<HTMLAnchorElement>('#public').href = link;
  const records = $<HTMLAnchorElement>('#records'); records.href = `/organiser/records/?t=${encodeURIComponent(code!)}`; records.hidden = c.role === 'scorer' || !c.matches.some((m) => m.r1 !== null);
  if (t.status !== 'draft') $('#plan').hidden = true;
  if (!filled) { filled = true; if (t.demo) demo(); else if (t.status === 'draft' && c.role === 'owner') planNote($('#plan'), t.only_score ? 'score' : 'tournament', code!); for (const i of $('#details').querySelectorAll<HTMLInputElement>('[name]')) i.value = String((t as any)[i.name] ?? ''); $<HTMLInputElement>('#make [name=venue]').value = t.place ?? ''; if (t.starts_on) $<HTMLInputElement>('#make [name=first]').value = t.starts_on + 'T08:00'; }
  set('#checks', reviewWarn(checks(c.sides, c.matches, bought.players)));
  $('#style').hidden = t.groups !== 1 || c.sides.length < 4 || c.matches.some((m) => m.stage !== 'group');
  $('#count').textContent = c.sides.length ? `(${c.sides.length})` : '';
  const groups = t.groups > 1 ? 'ABCD'.slice(0, t.groups).split('') : [];
  set('#sides', c.sides.map((s) => `<details class="card panel"${s.members.length ? '' : ' open'}><summary>${sidePic(s.id)}<b>${esc(s.name)}</b> <span class="muted">${groups.length ? `Group ${s.grp} · ` : ''}${s.members.length} players${s.captain ? ` · ${esc(s.captain)}` : ''}</span></summary>
    <form data-side="${s.id}"><div class="fields" style="margin-top:.8rem"><label>Team name<input name="name" required minlength="2" maxlength="40" value="${esc(s.name)}" /></label><label>Captain<input name="captain" maxlength="60" value="${esc(s.captain)}" /></label>${groups.length ? `<label>Group<select name="grp">${groups.map((g) => option(g, 'Group ' + g, g === s.grp)).join('')}</select></label>` : ''}</div>
      <div class="row" style="margin-top:.8rem"><button class="btn btn-primary btn-sm">Save team</button><button type="button" class="btn btn-ghost btn-sm" data-pic="side:${s.id}">Logo</button><button type="button" class="btn btn-danger btn-sm" data-rmside="${s.id}">Remove team</button></div></form>
    <ul class="list">${s.members.map((m) => `<li><span class="grow">${esc(m.name)} <span class="muted">${esc(m.role)}</span></span><button type="button" class="btn btn-ghost btn-sm" data-pic="member:${m.id}" aria-label="Photo of ${esc(m.name)}">Photo</button><button type="button" class="btn btn-ghost btn-sm" data-rmmember="${m.id}" aria-label="Remove ${esc(m.name)}">Remove</button></li>`).join('')}</ul>
    <form data-squad="${s.id}" style="margin-top:.8rem"><label>Add players, one on each line: name, role<textarea name="list" rows="3" required placeholder="Amit Rao, Batter"></textarea></label><button class="btn btn-ghost btn-sm" style="margin-top:.6rem">Add players</button></form></details>`).join('') || '<p class="muted">No teams yet.</p>');
  $('#make').hidden = t.groups === 0 || !!t.only_score;
  $('#say select').innerHTML = option('', 'Everybody') + c.sides.map((s) => option(s.id, s.name)).join('');
  set('#newslist', c.news.map((n) => `<li>${newsHtml(c, n)}<button type="button" class="btn btn-ghost btn-sm" data-wa="news:${n.id}">WhatsApp</button><button type="button" class="btn btn-ghost btn-sm" data-rmnews="${n.id}" aria-label="Remove announcement">Remove</button></li>`).join('') || '<li class="muted">No announcements yet.</li>');
  const picks = c.sides.map((s) => option(s.id, s.name)).join('');
  document.querySelectorAll('.pick').forEach((e) => { e.innerHTML = picks; });
  set('#matches', c.matches.map((m) => `<details class="card panel"><summary><div class="match">${matchHtml(c, m)}</div></summary>${moreHtml(c, m)}${matchForm(m)}</details>`).join('') || '<p class="muted">No matches yet.</p>');
  set('#points', t.groups && !t.only_score && c.matches.some((m) => m.stage === 'group') ? `<h2>Points table</h2>${tableHtml(c)}` : '');
}

let target = '';
function listen() {
  const copy = async (url: string, done = 'Link copied') => { try { await navigator.clipboard.writeText(url); say(done, true); } catch { prompt('Copy this:', url); } };
  const whatsapp = (kind: string) => {
    if (c.tournament.status === 'draft') { say(c.tournament.demo ? 'A demo is private, so there is no link to send. With a plan you can send this to your group' : 'Publish the tournament first: nobody can open the link in the message yet'); return $('#alert').scrollIntoView({ block: 'center' }); }
    const [k, id] = kind.split(':'), url = 'https://wa.me/?text=' + encodeURIComponent(k === 'schedule' ? scheduleText(c, link) : k === 'results' ? resultsText(c, link)
      : k === 'match' ? reminderText(c, c.matches.find((m) => m.id === Number(id))!, link) : newsText(c, c.news.find((n) => n.id === Number(id))!, link));
    if (url.length > 7000) return copy(decodeURIComponent(url.split('text=')[1]), 'This message is too long for a link, so it is copied. Paste it in WhatsApp');
    open(url, '_blank', 'noopener');
  };
  $('#copy').addEventListener('click', () => copy(link, c.tournament.status === 'draft' ? 'Link copied. Others can open it after you publish the tournament' : undefined));
  $('#manage').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target as HTMLFormElement, d = data(f), b = f.querySelector<HTMLButtonElement>('button:not([type=button])')!;
    if (f.id === 'details') {
      const { name, about, place, status, starts_on, ends_on, ...numbers } = d, t = c.tournament, played = c.matches.filter((m) => m.stage === 'group' && (m.status === 'done' || m.status === 'no_result')).length;
      if (played && (Number(d.pts_win) !== t.pts_win || Number(d.pts_tie) !== t.pts_tie) && !confirm(`${played} league result${played === 1 ? ' is' : 's are'} already saved. New points change the whole table at once. Tell every team with an announcement. Change the points?`)) return;
      filled = !await act(b, 'save_tournament', { p: { name, about, place, status, starts_on: starts_on || null, ends_on: ends_on || null, ...Object.fromEntries(Object.entries(numbers).map(([k, v]) => [k, Number(v)])) } }, 'Details saved');
      if (!filled) draw();
    } else if (f.id === 'import') { if (await act(b, 'import_auction', { p_auction: d.a }, 'Teams added')) { await loadPics(code!); draw(); } }
    else if (f.id === 'side') { if (await act(b, 'save_side', { p_side: null, p_name: d.name, p_captain: d.captain }, 'Team added')) f.reset(); }
    else if (f.id === 'make') {
      const pairs = groupMatches(c.sides);
      if (!pairs.length) return say('Add at least 2 teams first');
      const short = c.tournament.demo && c.sides.filter((s) => s.members.length !== DEMO.squad).map((s) => `${s.name} has ${s.members.length}`);
      if (short && short.length) { say(`Each team needs ${DEMO.squad} players in the demo. ${short.join(', ')}`); return $('#alert').scrollIntoView({ block: 'center' }); }
      const few = c.sides.filter((s) => s.members.length < 2).map((s) => s.name);
      if (!await review('Check your teams', `${reviewWarn([c.matches.length > 0 && 'The present list of matches is replaced.', few.length > 0 && `${few.join(', ')}: add players before the first match.`])}<p>${pairs.length} matches of ${c.tournament.overs} overs.</p>${c.sides.map((s) => reviewTeam(s.name, s.captain, s.members.map((m) => m.name))).join('')}`, 'Make the fixtures')) return;
      act(b, 'add_matches', { p_replace: true, p_matches: pairs.map(([side1, side2], i) => ({ side1, side2, at: timeOf(d.first, i, Number(d.per), Number(d.gap)), venue: d.venue })) }, `${pairs.length} matches made`);
    } else if (f.id === 'one') act(b, 'add_matches', { p_matches: [{ stage: d.stage, side1: Number(d.side1), side2: Number(d.side2), at: iso(d.at), venue: d.venue }] }, 'Match added');
    else if (f.dataset.side) act(b, 'save_side', { p_side: Number(f.dataset.side), p_name: d.name, p_captain: d.captain, p_grp: d.grp ?? null }, 'Team saved');
    else if (f.dataset.squad) act(b, 'add_members', { p_side: Number(f.dataset.squad), p_members: d.list.split('\n').map((l) => l.split(/[,\t]/)).filter((x) => x[0].trim()).map(([name, role]) => ({ name, role: role ?? '' })) }, 'Players added');
    else if (f.id === 'helper') { if (await act(b, 'add_helper', { p_name: d.name, p_role: d.role }, 'Link is ready. Press Copy link and send it to that person')) f.reset(); }
    else if (f.id === 'say') { if (await act(b, 'add_news', { p_side: d.side ? Number(d.side) : null, p_body: d.body }, 'Announcement published')) f.reset(); }
    else if (f.dataset.lineup) {
      const id = Number(f.dataset.lineup), ticked = new FormData(f).getAll('p').map(Number);
      if (c.matches.find((m) => m.id === id)!.balls) try {
        const gone = leftOut((await call<{ balls: Ball[] }>('match_card', { p_code: code, p_match: id })).balls, ticked, c.sides.flatMap((s) => s.members));
        if (gone.length && !confirm(`${gone.join(', ')} already batted or bowled in this match. Take them out only if a substitute plays for them. Take out?`)) return;
      } catch (e) { return say(text(e)); }
      act(b, 'set_lineup', { p_match: id, p_members: ticked }, 'Players saved');
    }
    else if (f.dataset.match) {
      const n = (v: string) => v === '' ? null : Number(v), b1 = d.b1 ? balls(d.b1) : null, b2 = d.b2 ? balls(d.b2) : null;
      if ((d.b1 && b1 === null) || (d.b2 && b2 === null)) return say('Write overs like 14.3 (14 overs and 3 balls). The number after the dot is 0 to 5');
      act(b, 'save_match', { p_match: Number(f.dataset.match), p: { status: d.status === 'walkover' ? 'no_result' : d.status, walkover: d.status === 'walkover', overs: n(d.overs), target: n(d.target), at: iso(d.at ?? ''), venue: d.venue, umpires: d.umpires, toss_winner: n(d.toss_winner), bat_first: Number(d.bat_first), r1: n(d.r1), w1: n(d.w1), b1, r2: n(d.r2), w2: n(d.w2), b2, winner: n(d.winner ?? ''), best: d.best, note: d.note } }, 'Match saved');
    }
  });
  $('#manage').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-pic],button[data-rmside],button[data-rmmember],button[data-rmmatch],button[data-invite],button[data-rmhelper],button[data-wa],button[data-rmnews]');
    if (!b) return;
    const d = b.dataset;
    if (d.pic) { target = d.pic; $('#file').click(); }
    else if (d.wa) whatsapp(d.wa);
    else if (d.rmnews && confirm('Remove this announcement?')) act(b, 'remove_news', { p_news: Number(d.rmnews) }, 'Announcement removed');
    else if (d.invite) copy(`${location.origin}/organiser/join/#${d.invite}`);
    else if (d.rmhelper && confirm('Remove this helper? They can no longer change this tournament.')) act(b, 'remove_helper', { p_helper: Number(d.rmhelper) }, 'Helper removed');
    else if (d.rmside && confirm('Remove this team and its players?')) act(b, 'remove_side', { p_side: Number(d.rmside) }, 'Team removed');
    else if (d.rmmember && confirm('Remove this player from the team?')) act(b, 'remove_member', { p_member: Number(d.rmmember) }, 'Player removed');
    else if (d.rmmatch && confirm('Remove this match?')) act(b, 'remove_match', { p_match: Number(d.rmmatch) }, 'Match removed');
  });
  $('#next').addEventListener('click', () => {
    const go = (list: { stage: string; side1: number; side2: number }[]) => act($<HTMLButtonElement>('#next'), 'add_matches', { p_matches: list.map((x) => ({ ...x, venue: c.tournament.place })) }, 'Next round is ready. Open each match to set its time');
    try {
      if (iplStarted(c.matches) || (!$('#style').hidden && $<HTMLSelectElement>('#style select').value === 'ipl')) return void go(playoffs(c.table, c.matches));
      const { stage, pairs } = nextRound(c.tournament.groups, c.table, c.matches, c.sides.map((s) => [crypto.getRandomValues(new Uint32Array(1))[0], s.id]).sort((a, b) => a[0] - b[0]).map((x) => x[1]));
      go(pairs.map(([side1, side2]) => ({ stage, side1, side2 })));
    } catch (e) { say(text(e)); $('#alert').scrollIntoView({ block: 'center' }); }
  });
  $('#file').addEventListener('change', async (e) => {
    const i = e.currentTarget as HTMLInputElement, f = i.files?.[0], [kind, id] = target.split(':');
    i.value = ''; if (!f) return;
    try { await call('set_tournament_picture', { p_code: code, p_kind: kind, p_id: Number(id), p_pic: await picture(f, kind !== 'member') }); await loadPics(code!); draw(); say('Picture saved', true); } catch (err) { say(text(err)); }
  });
  $('#delete').addEventListener('click', async () => {
    if (prompt(`Write the name "${c.tournament.name}" to delete it for ever`)?.trim() !== c.tournament.name) return say('Not deleted');
    try { await call('delete_tournament', { p_code: code }); location.href = '/organiser/'; } catch (e) { say(text(e)); }
  });
}

async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session || !code) { location.href = '/organiser/'; return; }
  await loadPics(code);
  await load();
  listen();
  if (c.role === 'scorer') return;
  const mine = (await call<{ code: string; name: string; status: string }[]>('my_auctions')).filter((a) => a.status === 'finished');
  $('#import').hidden = !mine.length;
  $('#import select').innerHTML = mine.map((a) => option(a.code, a.name)).join('');
}
start().catch((e) => say(text(e)));
