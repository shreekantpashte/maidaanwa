// The signed-in organiser: who they are and what they made. Used by the organiser's home and the account page.
import type { User } from '@supabase/supabase-js';
import { call, demoSignIn, sb } from '../lib/supabase';
import { inr, DEMO, itemOf, PACKS, PLANS, REFUND_DAYS } from '../lib/plans';
import { esc, ist, say } from './room';

type Auction = { code: string; name: string; event_at: string | null; status: string };
type Tournament = { code: string; name: string; starts_on: string | null; status: string; role: string };
export const myAuctions = () => call<Auction[]>('my_auctions');
export const myTournaments = () => call<Tournament[]>('my_tournaments');
export const date = (d: string) => ist(d, { dateStyle: 'medium' });
export const signOut = async () => { await sb.auth.signOut(); location.href = '/organiser/'; };

// without location.hash: Google's answer comes back after a #, and a second # makes it unreadable
export async function signIn() {
  if (demoSignIn) return demoSignIn();
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname + location.search } });
  if (error) say(error.message);
}

export type Order = { id: number; service: string; amount: number; utr: string; status: 'pending' | 'approved' | 'rejected' | 'refund_asked' | 'refunded'; decided_at?: string | null; refund_utr?: string | null; note: string | null; auction: string | null; tournament: string | null; created_at: string; until?: string | null; email?: string; pack?: number | null; gone?: number; giver?: string | null; partner?: string | null; share?: number; phone?: string | null };
export type Contact = { phone: string | null; city: string | null; offers: boolean };
export type Plans = { admin: boolean; must_pay: boolean; pay: { upi: string; payee: string; contact: string | null } | null; can: { auction: number; tournament: number; score?: number }; orders: Order[] };
const STATE = { pending: 'Being checked', approved: 'Approved', rejected: 'Not accepted', refund_asked: 'Refund asked', refunded: 'Money returned' };
export function orderRow(o: Order, admin = false) {
  const used = o.gone ? `${o.gone} event${o.gone === 1 ? '' : 's'}` : [o.auction && 'the auction', o.tournament && 'the tournament'].filter(Boolean).join(' and ');
  const button = (ok: number, text: string, cls: string) => `<button type="button" class="btn ${cls} btn-sm" data-ok="${ok}" data-id="${o.id}">${text}</button>`;
  const open = o.status === 'pending' || o.status === 'refund_asked', recent = o.status === 'approved' && Date.now() - Date.parse(o.decided_at ?? '') < REFUND_DAYS * 864e5;
  const buttons = admin
    ? (used || o.status === 'refunded' ? '' : (o.status === 'approved' ? '' : button(1, o.status === 'refund_asked' ? 'Keep the plan' : 'Approve', 'btn-primary')) + (o.status === 'rejected' ? '' : button(0, 'Reject', 'btn-ghost'))) + (open || o.status === 'approved' ? `<button type="button" class="btn btn-ghost btn-sm" data-back="${o.id}">Money returned</button>` : '')
    : !used && (o.status === 'pending' || recent) ? `<button type="button" class="btn btn-ghost btn-sm" data-refund="${o.id}">Ask for a refund</button>` : '';
  return `<li><span class="grow" style="flex-basis:14rem"><b>${itemOf(o.service)?.name ?? esc(o.service)} · <span class="num">${inr(o.amount)}</span></b><br><span class="muted">${esc(date(o.created_at))} · reference <span class="num">${esc(o.utr)}</span>${admin ? ' · ' + esc(o.email ?? 'account deleted') + (o.phone ? ` · <a class="num" href="tel:+91${esc(o.phone)}">${esc(o.phone)}</a>` : '') + (o.partner ? ` · code of ${esc(o.partner)}` : '') : ''}${used ? ` · used for ${used}` : ''}${o.note ? ' · ' + esc(o.note) : ''}${o.refund_utr ? ` · returned with reference <span class="num">${esc(o.refund_utr)}</span>` : ''}</span></span><b class="order ${o.status}">${STATE[o.status]}</b>${buttons}</li>`;
}

/** "Your plan": what is paid, what is still free to use and where the rest was used. Hidden for the site owner and while payments are off. */
export function showPlans(box: HTMLElement, p: Plans) {
  const paid = p.orders.filter((o) => o.status === 'approved'), waiting = p.orders.some((o) => o.status === 'pending');
  box.hidden = !p.must_pay && !paid.length;
  const part = (what: string, code: string | null, href: string, over: boolean) => `<li>${code ? `${what}: used. <a href="${href}${code}">Open it</a>` : over ? `${what}: not used in time` : `<b>${what}: ready to use</b>`}</li>`;
  const cards = paid.filter((o) => !o.pack || o.giver).map((o) => {              // the events of my own package are inside its card
    const pack = PACKS.find((x) => x.id === o.service);
    if (pack) {
      const left = pack.events - (o.gone ?? 0), late = !!o.until && Date.parse(o.until) <= Date.now(), on = left > 0 && !late;
      return `<div class="card panel myplan${on ? ' on' : ''}"><p><b class="pname">${pack.name}</b> <span class="order ${on ? 'approved' : ''}">${on ? 'Active' : left ? 'Expired' : 'Used'}</span></p><ul><li><b>${left} of ${pack.events} tournaments left</b></li></ul><p class="muted">Your next event uses one. Or give them to your organisers.${o.until ? ` ${late ? 'Ended on' : 'Use them before'} <b>${esc(date(o.until))}</b>.` : ''}</p><a class="btn btn-primary btn-sm" href="/organiser/partner/">See or give events</a></div>`;
    }
    const full = o.service === 'full', book = o.service === 'score', unused = book ? !o.tournament : !o.auction || (full && !o.tournament), over = !!o.until && Date.parse(o.until) <= Date.now(), active = unused && !over;
    return `<div class="card panel myplan${active ? ' on' : ''}"><p><b class="pname">${PLANS.find((x) => x.id === o.service)?.name ?? esc(o.service)}</b> <span class="order ${active ? 'approved' : ''}">${active ? 'Active' : unused ? 'Expired' : 'Used'}</span></p><ul>${book ? part('Scorecards for 1 event', o.tournament, '/organiser/tournament/?t=', over) : part('1 real auction', o.auction, '/organiser/?a=', over)}${full ? part('1 tournament', o.tournament, '/organiser/tournament/?t=', over) : ''}</ul><p class="muted">${o.amount ? `Paid ${inr(o.amount)} on ${esc(date(o.created_at))}. For one event, not monthly.` : `Free for you${o.giver ? `, from ${esc(o.giver)}` : ''}. For one event.`}${unused && o.until ? ` ${over ? 'Ended on' : 'Use it before'} <b>${esc(date(o.until))}</b>.` : ''}</p></div>`;
  });
  const none = `<div class="card panel myplan"><p><b class="pname">No active plan</b></p><p class="muted">${waiting ? 'We are checking your payment. Your plan appears here after that.' : `Setting up is free. The free demo sells ${DEMO.players} players in a practice, and has one private tournament with ${DEMO.overs} overs of scoring. You need a plan for everything else.`}</p>${waiting ? '' : '<a class="btn btn-lime btn-sm" href="/pricing/">See plans</a> <a class="btn btn-ghost btn-sm" href="/organiser/demo/">Try the demo</a>'}</div>`;
  const extra = paid.length ? `<div class="row guides" style="margin-top:.8rem"><a class="btn btn-ghost btn-sm" href="/organiser/help/">Help: search a problem</a>${guideButtons([...new Set(paid.flatMap((o) => o.service === 'full' || o.service.startsWith('pack') ? ['auction', 'tournament', 'score'] : [o.service]))])}</div>` : '';
  box.innerHTML = `<h2>Your plan</h2><div class="myplans">${cards.some((c) => c.includes(' on"')) ? '' : none}${cards.join('')}</div>${extra}`;
  const g = box.querySelector<HTMLElement>('.guides'); if (g) onGuide(g);
}

/** The PDF guides are in a private folder: the database gives them only to an account that paid. */
export const guideButtons = (areas: string[]) => [['auction', 'Auction guide (PDF)'], ['tournament', 'Tournament guide (PDF)'], ['score', 'Scoring guide (PDF)']].filter(([f]) => areas.includes(f)).map(([f, t]) => `<button type="button" class="btn btn-ghost btn-sm" data-guide="${f}-guide.pdf">${t}</button>`).join('');
export const onGuide = (box: HTMLElement) => box.addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-guide]');
  if (!b) return;
  b.disabled = true;
  const { data, error } = await sb.storage.from('guides').download(b.dataset.guide!);
  b.disabled = false;
  if (error) return say('The guide could not be downloaded. Try again, or contact us');
  const a = document.createElement('a'), url = URL.createObjectURL(data);
  a.href = url; a.download = 'maidaanwa-' + b.dataset.guide; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
});
/** Paid, but not for one of these services: that part stays locked. The database checks it too. */
export const locked = (p: Plans, ...services: string[]) => p.must_pay && p.orders.some((o) => o.status === 'approved') && !p.orders.some((o) => o.status === 'approved' && (services.includes(o.service) || o.service.startsWith('pack')));
export const loadPlans = (box: HTMLElement) => call<Plans>('my_plans').then((p) => { showPlans(box, p); return p; }, () => null);

/** The line next to "Start the real auction" and the tournament status: does this need a payment? */
export async function planNote(box: HTMLElement, kind: 'auction' | 'tournament' | 'score', code = '') {
  const p = await call<Plans>('my_plans').catch(() => null);      // only a hint: the database decides
  if (!p?.must_pay || p.orders.some((o) => o.tournament && o.tournament === code)) return;
  const plan = PLANS.find((x) => x.id === (kind === 'tournament' ? 'full' : kind))!, what = kind === 'auction' ? 'Starting the real auction' : kind === 'score' ? 'Publishing these scorecards' : 'Publishing this tournament';
  box.innerHTML = p.can[kind] ? `${what} uses your approved plan.` : `${what} needs a plan (<b>${inr(plan.price)}</b>). ${kind === 'auction' ? `Free demo: a practice stops after ${DEMO.players} sold players.` : `Free demo: private, ${DEMO.overs} overs of scoring in each innings, no helpers.`} <a href="/organiser/pay/?plan=${plan.id}">See plans and pay</a>`;
  box.hidden = false;
}

const LABEL: Record<string, string> = { setup: 'Setting up', practice: 'Practice', live: 'Live', finished: 'Finished' };
export const auctionRow = (a: Auction) => `<li class="ev"><span class="grow" style="flex-basis:12rem"><b>${esc(a.name)}</b> <span class="muted">${LABEL[a.status]}${a.event_at ? ' · ' + esc(date(a.event_at)) : ''}</span></span><a class="btn btn-ghost btn-sm" href="/live/?a=${a.code}">Guest view</a><a class="btn btn-ghost btn-sm go" href="/organiser/?a=${a.code}">${a.status === 'finished' ? 'See results' : 'Open'}</a></li>`;
export const cupRow = (t: Tournament) => `<li class="ev"><span class="grow" style="flex-basis:12rem"><b>${esc(t.name)}</b> <span class="muted">${esc(t.status[0].toUpperCase() + t.status.slice(1))}${t.starts_on ? ' · ' + esc(date(t.starts_on)) : ''}${t.role === 'owner' ? '' : t.role === 'admin' ? ' · you are co-organiser' : ' · you are scorer'}</span></span>${t.status === 'draft' ? '' : `<a class="btn btn-ghost btn-sm" href="/tournament/?t=${t.code}">Public page</a>`}<a class="btn btn-ghost btn-sm go" href="/organiser/tournament/?t=${t.code}">Open</a></li>`;

/** Photo (or first letter), name and email, from the Google account. */
/** The switch for the public list. `on` null = taken out by the site owner; undefined = not to be shown. */
export function showListed(code: string, on: boolean | null | undefined, draft = false) {
  const box = document.querySelector<HTMLElement>('#listed')!, tick = box.querySelector('input')!, note = box.querySelector<HTMLElement>('#listed-draft')!;
  box.hidden = on === undefined; note.hidden = !draft;
  tick.checked = !!on; tick.disabled = on === null;
  tick.onchange = async () => {
    const want = tick.checked; tick.disabled = true;
    try { await call('set_listed', { p_code: code, p_on: want }); say(want ? draft ? 'Saved. It appears on the Watch page after you publish it' : 'Your event is on the Watch page now' : 'Only people with your link can find it now', true); }
    catch (e) { tick.checked = !want; say((e as Error).message); }
    tick.disabled = false;
  };
}
export function showUser(box: HTMLElement, u: User) {
  const name = String(u.user_metadata?.full_name || u.user_metadata?.name || u.email || 'Organiser'), photo = String(u.user_metadata?.avatar_url ?? '');
  box.querySelector('.uname')!.textContent = name;
  box.querySelector('.umail')!.textContent = u.email ?? '';
  const face = box.querySelector<HTMLElement>('.face')!;
  face.textContent = [...name][0].toUpperCase();
  if (!photo.startsWith('https://')) return;
  const img = new Image();
  img.referrerPolicy = 'no-referrer'; img.alt = '';
  img.onload = () => face.replaceChildren(img);                    // the letter stays if Google does not give the photo
  img.src = photo;
}
