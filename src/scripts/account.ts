// The signed-in organiser: who they are and what they made. Used by the organiser's home and the account page.
import type { User } from '@supabase/supabase-js';
import { call, sb } from '../lib/supabase';
import { esc, ist } from './room';

type Auction = { code: string; name: string; event_at: string | null; status: string };
type Tournament = { code: string; name: string; starts_on: string | null; status: string; role: string };
export const myAuctions = () => call<Auction[]>('my_auctions');
export const myTournaments = () => call<Tournament[]>('my_tournaments');
export const date = (d: string) => ist(d, { dateStyle: 'medium' });
export const signOut = async () => { await sb.auth.signOut(); location.href = '/organiser/'; };

const LABEL: Record<string, string> = { setup: 'Setting up', practice: 'Practice', live: 'Live', finished: 'Finished' };
export const auctionRow = (a: Auction) => `<li><span class="grow" style="flex-basis:12rem"><b>${esc(a.name)}</b> <span class="muted">${LABEL[a.status]}${a.event_at ? ' · ' + esc(date(a.event_at)) : ''}</span></span><a class="btn btn-ghost btn-sm" href="/live/?a=${a.code}">Guest view</a><a class="btn btn-ghost btn-sm" href="/organiser/?a=${a.code}">${a.status === 'finished' ? 'See results' : 'Open'}</a></li>`;
export const cupRow = (t: Tournament) => `<li><span class="grow" style="flex-basis:12rem"><b>${esc(t.name)}</b> <span class="muted">${esc(t.status[0].toUpperCase() + t.status.slice(1))}${t.starts_on ? ' · ' + esc(date(t.starts_on)) : ''}${t.role === 'owner' ? '' : t.role === 'admin' ? ' · you are co-organiser' : ' · you are scorer'}</span></span>${t.status === 'draft' ? '' : `<a class="btn btn-ghost btn-sm" href="/tournament/?t=${t.code}">Public page</a>`}<a class="btn btn-ghost btn-sm" href="/organiser/tournament/?t=${t.code}">Open</a></li>`;

/** Photo (or first letter), name and email, from the Google account. */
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
