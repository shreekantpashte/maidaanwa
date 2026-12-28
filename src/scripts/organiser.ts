// Organiser: create an auction, set it up, run it. Every action is a database function that checks the owner.
import { auctionRow, cupRow, loadPlans, locked, myAuctions, myTournaments, planNote, showListed, showUser, signIn, signOut } from './account';
import { again } from './again';
import { excelText } from '../lib/excel';
import { info, limitsHtml } from '../lib/explain';
import { autoRules, rupees, type RuleNumbers } from '../lib/rules';
import { sb, call, demoSignIn } from '../lib/supabase';
import { parsePlayers, type NewPlayer } from '../lib/players';
import { picture, sameName } from '../lib/pictures';
import { DEMO } from '../lib/plans';
import { $, chip, esc, ist, openRoom, pic, review, reviewTeam, reviewWarn, say, set, steps, type Player, type State } from './room';

const count = (n: number) => `${n} player${n === 1 ? '' : 's'}`;

const code = new URLSearchParams(location.search).get('a');
let room: ReturnType<typeof openRoom>, links: Record<string, string> = {};
const errText = (e: unknown) => (e as Error).message;
/** An error the organiser must see, also when the button was far down the page. */
const fail = (msg: string) => { say(msg); $('#alert').scrollIntoView({ block: 'nearest' }); };

/** Run one action with its button locked, then show the result. Returns false if it failed. */
async function act(b: HTMLButtonElement | null, fn: string, args: Record<string, unknown> = {}, done?: string) {
  if (b) b.disabled = true;
  try { await call(fn, { p_code: code, ...args }); say(done ?? null, true); await refresh(); return true; }
  catch (e) { fail(errText(e)); return false; }
  finally { if (b) b.disabled = false; if (room.state) view(room.state); }
}
async function refresh() { links = await call('team_links', { p_code: code }); await room.load(); }
const onForm = (sel: string, fn: (f: HTMLFormElement, d: Record<string, string>, b: HTMLButtonElement) => void) =>
  $<HTMLFormElement>(sel).addEventListener('submit', (e) => { e.preventDefault(); const f = e.currentTarget as HTMLFormElement; fn(f, Object.fromEntries(new FormData(f)) as Record<string, string>, f.querySelector('button:not([type=button])')!); });

const LETTERS = 'ABCDEFGHIJ', field = (n: string) => $<HTMLInputElement>(`#rules [name=${n}]`);
type Prices = Omit<ReturnType<typeof autoRules>, 'purse'>;
/** Puts prices into the form, in lakhs. The number of group boxes follows the prices. */
function showPrices(p: Prices) {
  $('#bases').innerHTML = p.bases.map((x, i) => `<div class="f"><label>Base price, Group ${LETTERS[i]}, ₹ Lakh<input name="base${i}" type="number" inputmode="decimal" min="0.1" max="100" step="0.1" required value="${x / 10}" /></label><button type="button" class="info" data-info="base${i}" aria-label="About base price, Group ${LETTERS[i]}">i</button></div>`).join('');
  for (const i of $('#rules').querySelectorAll<HTMLInputElement>('[data-money]')) i.value = String((p as any)[i.name] / 10);
  $('#limits').innerHTML = limitsHtml(typed());
}
/** The numbers in the form now, saved or not. */
function typed(): RuleNumbers {
  const units = (i: HTMLInputElement) => Math.round(Number(i.value) * 10);       // lakhs to steps of 10,000
  const money = [...$('#rules').querySelectorAll<HTMLInputElement>('[data-money]')].map((i) => [i.name, units(i)]);
  return { ...Object.fromEntries(money), purse: units(field('purse')), timer: Number(field('timer').value), squad: Number(field('squad').value), bases: [...$('#bases').querySelectorAll('input')].map(units) };
}
/** What the list really needs: players per team and number of groups. */
const need = (s: State) => ({ each: Math.ceil(s.players.length / s.teams.length), groups: Math.max(...s.players.map((p) => LETTERS.indexOf(p.grp) + 1)) });

let filled = false, noted = false;
/** Once, when the auction is known: a demo has its own note and no real start. */
function note(demo: boolean) {
  noted = true;
  showListed(code!, demo ? undefined : room.state!.auction.listed);
  if (!demo) return void planNote($('#plan'), 'auction');
  $('#demo').hidden = false; $('#go').hidden = true; $('#start-text').textContent = 'You see all details once more before it starts. After the start you can clear it, correct the lists and start again.'; $('#practise').textContent = 'Check details and start'; $('#practise').className = 'btn btn-primary'; $<HTMLAnchorElement>('#manage .back').href = '/organiser/demo/';
}
/** All details once more. The same for a demo and for the real auction. */
function check(go: string) {
  const { auction: a, teams, players } = room.state!, both = teams.filter((t) => players.some((p) => p.name.trim().toLowerCase() === t.captain.trim().toLowerCase())).map((t) => t.captain), over = players.length % teams.length;
  return review('Check your details', `<p class="muted">Teams, players and rules are locked after the start.${a.demo ? '' : ` <b>The real ${a.draw ? 'draw' : 'auction'} cannot be run again.</b>`}</p>
    ${reviewWarn([both.length > 0 && `${both.join(', ')}: this name is a captain and also in the player list. Captains must not be in the list.`, over > 0 && `${players.length} players for ${teams.length} teams: the teams will not have the same number of players.`])}
    <p><b>${esc(a.name)}</b><br>${a.draw ? 'Lucky draw: captains take turns and open a hidden card. No money, no bids.' : `${rupees(a.purse)} for each team · base prices ${a.bases.map((b, i) => `${LETTERS[i]} ${rupees(b)}`).join(', ')} · highest price ${rupees(a.max_bid)} · ${a.timer} seconds after each bid`}</p>
    <h3>${teams.length} teams</h3><p>${teams.map((t) => `<b>${esc(t.name)}</b> (${esc(t.captain)})`).join(', ')}</p>
    ${a.bases.map((_, i) => players.filter((p) => p.grp === LETTERS[i])).filter((g) => g.length).map((g) => reviewTeam('Group ' + g[0].grp, null, g.map((p) => p.name))).join('')}`, go);
}
let asked = false;
/** The teams can be downloaded for 1 year after the auction. */
async function downloads() {
  try {
    const { until, open } = await call<{ until: string; open: boolean }>('event_records', { p_code: code }), day = ist(until, { day: 'numeric', month: 'long', year: 'numeric' });
    $('#csv').hidden = !open; $('#until').hidden = false;
    $('#until').textContent = open ? `You can download the teams until ${day}.` : `The download closed on ${day}, 1 year after the auction. The result can still be read on the live screen.`;
  } catch (e) { asked = false; say((e as Error).message); }
}
function view(s: State) {
  if (!noted) note(!!s.auction.demo);
  const { auction: a, teams, players, lot } = s, setup = a.status === 'setup', running = ['practice', 'live'].includes(a.status);
  $('#name').textContent = a.name;
  if (a.demo) set('#steps', steps([[teams.length > 1, `Add your teams and captains: ${teams.length} of 2 to ${DEMO.teams}`], [teams.length > 1 && (!setup || players.length === teams.length * DEMO.squad), `Add your players: ${players.length} of ${Math.max(2, teams.length) * DEMO.squad}. That is ${DEMO.squad} for each team`], [!setup, 'Check the details and start'],
    [players.filter((p) => p.status === 'placed').length >= DEMO.players, a.draw ? `Open the cards. The demo stops after ${DEMO.players} players` : `Press Next player and bid with the team buttons. The demo stops after ${DEMO.players} sold players`]]));
  $('#setup').hidden = $('#start-box').hidden = !setup;
  $('#run').hidden = setup;
  // auction or lucky draw
  for (const i of document.querySelectorAll<HTMLInputElement>('#ways input')) i.checked = (i.value === 'draw') === !!a.draw;
  for (const e of document.querySelectorAll<HTMLElement>('[data-bids]')) e.hidden = !!a.draw;
  $('#draw-rule').hidden = $('#draw-help').hidden = !a.draw; $<HTMLAnchorElement>('#draw-rules').href = `/rules/?a=${code}`;
  if (!a.demo) $('#go').textContent = a.draw ? 'Start the real draw' : 'Start the real auction';
  $('#pics-box').hidden = !setup || !teams.length && !players.length;
  $('#links-box').hidden = a.status === 'finished' || !teams.length;
  if (a.status === 'finished' && !asked) { asked = true; downloads(); }
  if (setup && !filled) {
    filled = true;
    for (const n of ['name', 'timer', 'squad']) field(n).value = String((a as any)[n]);
    field('groups').value = String(a.bases.length);
    field('purse').value = String(a.purse / 10);
    showPrices(a);
    // datetime-local has no time zone: show and save India time
    if (a.event_at) $<HTMLInputElement>('#rules [name=event_at]').value = new Date(Date.parse(a.event_at) + 5.5 * 3600e3).toISOString().slice(0, 16);
  }
  if (setup) {
    const np = players.length, nt = teams.length, fit = $('#fit'), { each, groups } = nt && np ? need(s) : { each: 0, groups: 0 };
    const wrong = np < nt * 6 ? `${np} players for ${nt} teams. Add ${nt * 6 - np} more: each team needs at least 6.` : np > nt * 15 ? `${np} players are too many for ${nt} teams: at most 15 each. Add a team.` : '';
    fit.hidden = !each || (!wrong && (!!a.draw || (each === a.squad && groups === a.bases.length)));
    fit.firstElementChild!.textContent = wrong || `Your list has ${each} players per team and ${groups} groups. The prices were made for ${a.squad} players and ${a.bases.length} groups.`;
    fit.querySelector('button')!.hidden = !!wrong;
  }
  $('#count').textContent = players.length ? `(${players.length})` : '';
  set('#plist', players.map((p) => `<li>${chip(p.grp)}${pic('players', p.id)}<span class="grow">${esc(p.name)}${p.role ? ` <span class="muted">${esc(p.role)}</span>` : ''}</span><button type="button" class="btn btn-ghost btn-sm" data-pic="player:${p.id}" aria-label="Photo of ${esc(p.name)}">Photo</button><button type="button" class="btn btn-ghost btn-sm" data-rmp="${p.id}" aria-label="Remove ${esc(p.name)}">Remove</button></li>`).join(''));
  set('#links', teams.map((t) => `<li>${pic('teams', t.id)}<span class="grow"><b>${esc(t.name)}</b> <span class="muted">${esc(t.captain)} · ${t.ready ? 'ready' : 'not accepted yet'}</span></span>
    ${t.ready ? '' : `<button type="button" class="btn btn-ghost btn-sm" data-copy="${t.id}">Copy link</button><button type="button" class="btn btn-ghost btn-sm" data-wa="${t.id}">WhatsApp</button>`}
    <button type="button" class="btn btn-ghost btn-sm" data-new="${t.id}">New link</button>${setup ? `<button type="button" class="btn btn-ghost btn-sm" data-pic="team:${t.id}" aria-label="Logo of ${esc(t.name)}">Logo</button><button type="button" class="btn btn-ghost btn-sm" data-rmt="${t.id}" aria-label="Remove ${esc(t.name)}">Remove</button>` : ''}</li>`).join(''));

  const open = lot?.status === 'open', left = players.filter((p) => p.status !== 'placed'), paused = open && lot.paused_left !== null;
  $('#next').parentElement!.parentElement!.hidden = !running;
  $<HTMLButtonElement>('#next').disabled = open || (a.status === 'practice' && !left.length);
  $('#next').textContent = a.draw ? left.length ? `Open a card for ${teams.find((t) => t.id === a.draw_team)?.name}` : 'All cards are open' : left.length ? (left.every((p) => p.status === 'left') ? 'Draw next player' : 'Next player') : 'Finish auction';
  $('#pause').hidden = $('#cancel').hidden = !!a.draw;
  $<HTMLButtonElement>('#pause').disabled = !open;
  $('#pause').textContent = paused ? 'Continue' : 'Pause';
  $<HTMLButtonElement>('#cancel').disabled = !lot || !['open', 'sold'].includes(lot.status);
  $('#cancel').textContent = open ? 'Cancel this bidding' : 'Cancel this sale';
  $('#end').hidden = a.status !== 'practice';
  // corrections after the start; not while somebody is on the stage
  $('#fix').hidden = setup && !teams.length && !players.length;
  $('#fix-late').hidden = $('#fix-swap').hidden = $('#fix-undo').hidden = !(['live', 'finished'].includes(a.status) || (a.demo && a.status === 'practice'));
  const closed = players.filter((p) => p.status === 'waiting');
  $('#fix-out').hidden = !a.draw || !closed.length || $('#fix-swap').hidden;
  if (a.draw) $('#fix-undo').hidden = true;
  $('#fix-wait').hidden = !((a.status === 'live' || a.demo) && open);
  const inTeam = (p: Player) => teams.find((t) => t.id === p.team_id)?.name, opt = (v: string | number, text: string) => `<option value="${v}">${esc(text)}</option>`;
  set('#fix-swap select', opt('', 'Choose') + players.map((p) => opt(p.id, `${p.name} (${inTeam(p) ?? 'no team'})`)).join(''));
  set('#fix-out select', opt('', 'Choose') + closed.map((p) => opt(p.id, `${p.name} (Group ${p.grp})`)).join(''));
  set('#fix-undo select', opt('', 'Choose') + players.filter((p) => p.price).map((p) => opt(p.id, `${p.name}: ${inTeam(p)}, ${rupees(p.price!)}`)).join(''));
  set('#fix-name select', opt('', 'Choose') + teams.map((t) => opt('team:' + t.id, `Team ${t.name}`)).join('') + players.map((p) => opt('player:' + p.id, p.name)).join(''));
  $('#for-captain').hidden = !open || paused || lot.next === null;
  set('#bids', open ? teams.filter((t) => t.id !== lot.team_id && lot.next !== null && (t.max ?? 0) >= lot.next)
    .map((t) => `<button type="button" class="btn btn-ghost btn-sm" data-bid="${t.id}" data-amt="${lot.next}">${esc(t.name)}: ${rupees(lot.next!)}</button>`).join('') : '');
}

const linkOf = (id: string) => `${location.origin}/bid/#${links[id]}`;
const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); say('Link copied', true); } catch { prompt('Copy this link:', text); } };

function manage() {
  $('#manage').hidden = false;
  $<HTMLAnchorElement>('#live').href = `/live/?a=${code}`;
  room = openRoom(code!, view);
  $('#copy-live').addEventListener('click', () => copy(`${location.origin}/live/?a=${code}`));
  onForm('#rules', (_f, d, b) => {
    act(b, 'save_rules', { p: { ...typed(), name: d.name, event_at: d.event_at ? d.event_at + ':00+05:30' : null } }, 'Rules saved');
  });
  $('#rules').addEventListener('input', (e) => {
    if (!$<HTMLFormElement>('#rules').checkValidity()) return;
    if (!(e.target as HTMLElement).matches('[data-auto]')) { $('#limits').innerHTML = limitsHtml(typed()); return; }
    const [squad, groups, purse] = ['squad', 'groups', 'purse'].map(field);
    showPrices(autoRules(Math.round(Number(purse.value) * 10), Number(squad.value), Number(groups.value)));
  });
  const reprice = (squad: number, groups: number) => { filled = false; return { p: autoRules(room.state!.auction.purse, squad, groups) }; };
  $('#fit button').addEventListener('click', (e) => { const { each, groups } = need(room.state!); act(e.currentTarget as HTMLButtonElement, 'save_rules', reprice(each, groups), 'Prices updated. Captains must accept the rules again'); });
  $('#ways').addEventListener('change', async (e) => {
    const draw = (e.target as HTMLInputElement).value === 'draw';
    if (room.state!.teams.some((t) => t.ready) && !confirm('The rules change, so every captain must open the link and accept again. Continue?')) return view(room.state!);
    if (!await act(null, 'set_draw', { p_draw: draw }, draw ? 'Lucky draw is chosen' : 'Auction is chosen')) view(room.state!);
  });
  onForm('#fix-late form', async (f, d, b) => {
    const { players, errors } = parsePlayers(d.list);
    if (errors.length || !players.length) return fail(errors.slice(0, 5).join('. ') || 'Write at least one player');
    const low = (n: string) => n.trim().toLowerCase(), twice = players.filter((p, i) => room.state!.players.some((x) => low(x.name) === low(p.name)) || players.findIndex((x) => low(x.name) === low(p.name)) < i);
    if (twice.length) return fail(`Already in the list: ${twice.map((p) => p.name).join(', ')}. If this is another person, add something to the name, for example ${twice[0].name} 2. Nobody was added yet`);
    if (!confirm(`Add ${count(players.length)}? Teams get more places, and the ${room.state!.auction.draw ? 'draw' : 'auction'} opens again for them.`)) return;
    if (await act(b, 'late_players', { p_players: players, p_reason: d.reason }, room.state!.auction.draw ? `${count(players.length)} added. The captains can go on opening cards` : `${count(players.length)} added. Press Next player to go on`)) { f.reset(); $('#run').scrollIntoView(); }
  });
  onForm('#fix-swap form', async (f, d, b) => { if (await act(b, 'replace_player', { p_player: Number(d.id), p_name: d.name, p_role: d.role, p_reason: d.reason }, 'Player replaced. Everyone sees it in the record')) f.reset(); });
  onForm('#fix-out form', async (f, d, b) => { if (confirm('Take this card out of the draw? This cannot be undone, but you can add the player again as a late player.') && await act(b, 'player_out', { p_player: Number(d.id), p_reason: d.reason }, 'The card is out. Everyone sees it in the record')) f.reset(); });
  onForm('#fix-undo form', async (f, d, b) => {
    if (!confirm('Undo this sale? The money returns and the player comes up for bidding again.')) return;
    if (await act(b, 'cancel_sale', { p_player: Number(d.id), p_reason: d.reason }, 'Sale cancelled. Press Next player to auction the player again')) { f.reset(); $('#run').scrollIntoView(); }
  });
  const fixName = $<HTMLFormElement>('#fix-name form'), box2 = (n: string) => fixName.querySelector<HTMLInputElement>(`[name=${n}]`)!;
  fixName.querySelector('select')!.addEventListener('change', (e) => {
    const [kind, id] = (e.target as HTMLSelectElement).value.split(':'), s = room.state!, t = s.teams.find((x) => x.id === Number(id)), p = s.players.find((x) => x.id === Number(id));
    $('#extra-label').textContent = kind === 'team' ? 'Captain' : 'Role';
    box2('name').value = (kind === 'team' ? t?.name : p?.name) ?? ''; box2('extra').value = (kind === 'team' ? t?.captain : p?.role) ?? ''; box2('extra').required = kind === 'team';
  });
  onForm('#fix-name form', async (f, d, b) => { const [kind, id] = d.id.split(':'); if (await act(b, 'fix_name', { p_kind: kind, p_id: Number(id), p_name: d.name, p_extra: d.extra }, 'Name corrected')) f.reset(); });
  onForm('#team', async (f, d, b) => { if (await act(b, 'add_team', { p_name: d.name, p_captain: d.captain })) f.reset(); });
  const add = async (players: NewPlayer[], b: HTMLButtonElement) => {
    b.disabled = true;
    try {
      const { bases, squad } = room.state!.auction, groups = Math.max(...players.map((p) => LETTERS.indexOf(p.grp) + 1)), more = groups > bases.length;
      if (more) await call('save_rules', { p_code: code, ...reprice(squad, groups) });   // a new group needs a price first
      const n = await call<number>('add_players', { p_code: code, p_players: players });
      await refresh();
      say(`${count(n)} added${n < players.length ? `. ${players.length - n} ${players.length - n === 1 ? 'was' : 'were'} already in the list` : ''}${more && !room.state!.auction.draw ? `. There are now ${groups} groups, so the prices were updated. Check them in the rules` : ''}`, true);
      return true;
    } catch (e) { fail(errText(e)); return false; } finally { b.disabled = false; }
  };
  onForm('#add', async (f, d, b) => {
    const { players, errors } = parsePlayers(d.list);
    if (errors.length) return fail(errors.slice(0, 5).join('. ') + (errors.length > 5 ? `. And ${errors.length - 5} more.` : ''));
    if (!players.length) return fail('Write at least one player');
    if (await add(players, b)) f.reset();
  });
  again(() => room.state!, add);
  $('#file').addEventListener('change', async (e) => { const i = e.currentTarget as HTMLInputElement; const f = i.files?.[0]; i.value = ''; if (!f) return; try { $<HTMLTextAreaElement>('#add textarea').value = /\.xlsx?$/i.test(f.name) ? await excelText(f) : await f.text(); say('List loaded. Check it, then press Add players', true); } catch (err) { say(errText(err)); } });

  // one hidden file box: `one` is the row whose button was pressed; empty = match the files by name
  const box = $<HTMLInputElement>('#pics');
  let one = '';
  const choose = (target: string) => { one = target; box.multiple = !target; box.click(); };
  $('#many').addEventListener('click', () => choose(''));
  box.addEventListener('change', async () => {
    const files = [...box.files!], bad: string[] = [], { teams, players } = room.state!;
    box.value = '';
    let n = 0;
    for (const f of files) {
      const t = teams.find((x) => sameName(f.name, x.name)), p = players.find((x) => sameName(f.name, x.name));
      const [kind, id] = one ? one.split(':') : t ? ['team', t.id] : ['player', p?.id];
      if (!id) { bad.push(`${f.name}: no player or team has this name`); continue; }
      say(`Saving ${n + 1} of ${files.length}…`, true);
      try { await call('set_picture', { p_code: code, p_kind: kind, p_id: Number(id), p_pic: await picture(f, kind === 'team') }); n++; }
      catch (e) { bad.push(`${f.name}: ${errText(e)}`); }
    }
    await refresh();
    say([`${n} pictures saved`, ...bad.slice(0, 5), ...(bad.length > 5 ? [`And ${bad.length - 5} more`] : [])].join('. '), !bad.length);
  });

  $('#manage').addEventListener('click', (e) => {
    const key = (e.target as HTMLElement).closest<HTMLElement>('[data-info]')?.dataset.info;
    if (!key) return;
    const [title, text] = info(key, typed()), box = $('#info');
    $('#info-title').textContent = title; box.querySelector('p')!.textContent = text;
    box.showPopover();
  });
  $('#manage').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-pic],button[data-rmp],button[data-rmt],button[data-copy],button[data-wa],button[data-new],button[data-bid]');
    if (!b) return;
    const d = b.dataset, s = room.state!, team = (id: string) => s.teams.find((t) => t.id === Number(id))!;
    if (d.pic) choose(d.pic);
    else if (d.rmp) act(b, 'remove_player', { p_player: Number(d.rmp) });
    else if (d.rmt && confirm(`Remove ${team(d.rmt).name}?`)) act(b, 'remove_team', { p_team: Number(d.rmt) });
    else if (d.copy) copy(linkOf(d.copy));
    else if (d.wa) open(`https://wa.me/?text=${encodeURIComponent(`${s.auction.name}: ${team(d.wa).name}, this is your private captain’s link. Open it on the phone you will use and accept the rules. Do not forward it.\n${linkOf(d.wa)}`)}`, '_blank', 'noopener');
    else if (d.new && confirm(`Make a new link for ${team(d.new).name}? The old phone stops working, and everyone sees this in the record.`)) act(b, 'new_link', { p_team: Number(d.new) }, 'New link is ready. Send it to the captain');
    else if (d.bid) act(b, 'organiser_bid', { p_team: Number(d.bid), p_lot: s.lot!.id, p_amount: Number(d.amt) });
  });

  const on = (sel: string, fn: (b: HTMLButtonElement) => void) => $(sel).addEventListener('click', () => fn($<HTMLButtonElement>(sel)));
  const enough = () => { const { teams: t, players: p, auction: a } = room.state!, most = a.demo ? t.length * DEMO.squad : Infinity; if (t.length > 1 && p.length >= t.length * 6 && p.length <= most) return true; say(t.length < 2 ? 'Add at least 2 teams' : p.length > most ? `The demo has exactly ${DEMO.squad} players for each team: ${most} for ${t.length} teams, and you have ${p.length}. Remove ${p.length - most}, or add a team` : `Each team needs at least 6 players: ${t.length * 6} for ${t.length} teams, and you have ${p.length}`); $('#alert').scrollIntoView({ block: 'center' }); return false; };
  on('#practise', async (b) => { if (!room.state!.auction.demo || (enough() && await check('Start the demo'))) act(b, 'start_auction', { p_practice: true }); });
  on('#go', async (b) => { if (enough() && await check(room.state!.auction.draw ? 'Start the real draw' : 'Start the real auction')) act(b, 'start_auction', { p_practice: false }); });
  on('#next', (b) => { const a = room.state!.auction; act(b, a.draw ? 'draw_for' : 'next_player', a.draw ? { p_team: a.draw_team } : {}); });
  on('#pause', (b) => act(b, 'pause_auction', { p_pause: room.state!.lot!.paused_left === null }));
  on('#end', (b) => confirm('Clear this practice?') && act(b, 'end_practice'));
  on('#cancel', (b) => { const id = room.state!.lot!.id, reason = prompt('Why? Everyone will see this reason.'); if (reason !== null) act(b, 'cancel_lot', { p_lot: id, p_reason: reason }); });
  on('#csv', () => {
    const { teams, players, auction: { draw } } = room.state!;
    const cell = (v: unknown) => { let x = String(v ?? ''); if (/^[=+\-@]/.test(x)) x = `'${x}`; return /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
    const rows = [['Team', 'Captain', 'Player', 'Group', 'Role', ...(draw ? [] : ['Price (₹ Lakh)']), 'In place of'], ...teams.flatMap((t) => players.filter((p) => p.team_id === t.id).map((p) => [t.name, t.captain, p.name, p.grp, p.role, ...(draw ? [] : [p.price ? p.price / 10 : 'Draw']), p.instead_of]))];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
    a.download = draw ? 'draw-teams.csv' : 'auction-teams.csv'; a.click();
  });
  return refresh();
}

async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    $('#signin').hidden = false;
    $('#demo-note').hidden = !demoSignIn;
    $('#google').addEventListener('click', signIn);
    return;
  }
  if (code) return manage();
  $('#home').hidden = false;
  showUser($('#me'), session.user);
  loadPlans($('#plans')).then((p) => { for (const [id, ...s] of [['auctions', 'auction', 'full'], ['cups', 'full'], ['books', 'score', 'full']]) { const no = !!p && locked(p, ...s); $(`#${id}-open`).hidden = no; $(`#${id}-locked`).hidden = !no; } });
  $('#out').addEventListener('click', signOut);
  onForm('#new', async (_f, d) => { try { location.href = `/organiser/?a=${await call<string>('create_auction', { p_name: d.name })}`; } catch (e) { say(errText(e)); } });
  $('#mine').innerHTML = (await myAuctions()).map(auctionRow).join('') || '<li class="muted">No auctions yet.</li>';
  onForm('#newbook', async (_f, d) => { try { location.href = `/organiser/tournament/?t=${await call<string>('create_scorebook', { p_name: d.name })}`; } catch (e) { say(errText(e)); } });
  onForm('#newcup', async (_f, d) => { try { location.href = `/organiser/tournament/?t=${await call<string>('create_tournament', { p_name: d.name })}`; } catch (e) { say(errText(e)); } });
  $('#cups').innerHTML = (await myTournaments()).map(cupRow).join('') || '<li class="muted">No tournaments yet.</li>';
}
start().catch((e) => say(errText(e)));
