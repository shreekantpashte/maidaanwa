// The revenue report of the site owner, from the list of payments. Approved payments are money, until it is sent back.
import { itemOf, PLANS } from './plans.ts';
export type Payment = { id: number; service: string; amount: number; utr: string; status: string; auction: string | null; tournament: string | null; created_at: string; decided_at?: string | null; email?: string; refunded_at?: string | null; refund_utr?: string | null; gone?: number; partner?: string | null; share?: number; share_at?: string | null };
/** The three plans, and all packages together. */
export const GROUPS = [...PLANS.map((p) => ({ id: p.id as string, name: p.name as string })), { id: 'pack', name: 'Packages' }];
const used = (o: Payment) => !!(o.auction || o.tournament || o.gone);
const month = (at: string) => new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
const sum = (list: Payment[]) => list.reduce((n, o) => n + o.amount, 0);

export function revenue(all: Payment[]) {
  // money that a customer wants back still counts until it is sent back
  const asked = all.filter((o) => o.status === 'refund_asked'), paid = all.filter((o) => o.status === 'approved' || (o.status === 'refund_asked' && o.decided_at)), when = (o: Payment) => month(o.decided_at ?? o.created_at);
  const line = (list: Payment[]) => ({ count: list.length, sum: sum(list) });
  return {
    total: line(paid), waiting: line(all.filter((o) => o.status === 'pending')), refused: line(all.filter((o) => o.status === 'rejected')),
    asked: line(asked), returned: line(all.filter((o) => o.status === 'refunded')),
    unused: line(paid.filter((o) => !used(o))), customers: new Set(paid.map((o) => o.email)).size,
    shares: { count: paid.filter((o) => o.share && used(o)).length, sum: paid.reduce((n, o) => n + (used(o) ? o.share ?? 0 : 0), 0) },
    plans: GROUPS.map((p) => ({ name: p.name, ...line(paid.filter((o) => o.service.startsWith(p.id))) })),
    months: [...new Set(paid.map(when))].sort().reverse().map((m) => ({ month: m, plans: GROUPS.map((p) => sum(paid.filter((o) => when(o) === m && o.service.startsWith(p.id)))), ...line(paid.filter((o) => when(o) === m)) })),
  };
}
/** For Excel. A cell that starts like a formula gets an apostrophe. */
const csv = (rows: unknown[][]) => '\ufeff' + rows.map((r) => r.map((x) => { const s = String(x ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? "'" : '') + s.replace(/"/g, '""')}"`; }).join(',')).join('\r\n');
const day = (at?: string | null) => at ? new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : '';
export type Lead = { id: string; name: string | null; kind: string; phone: string | null; city: string | null; email: string | null; since: string };
export const contactsCsv = (all: Lead[]) => csv([['Name', 'Type', 'Mobile', 'City', 'Email', 'Said yes on'], ...all.map((c) => [c.name, c.kind, c.phone, c.city, c.email, day(c.since)])]);
export function paymentsCsv(all: Payment[]) {
  return csv([['Payment', 'Sent on', 'Decided on', 'Plan', 'Rupees', 'State', 'UTR', 'Customer', 'Auction', 'Tournament', 'Returned on', 'Refund UTR', 'Partner', 'Share', 'Share paid on'], ...all.map((o) => [o.id, day(o.created_at), day(o.decided_at), itemOf(o.service)?.name ?? o.service, o.amount, o.status, `UTR ${o.utr}`, o.email, o.auction, o.tournament, day(o.refunded_at), o.refund_utr && `UTR ${o.refund_utr}`, o.partner, o.share || '', day(o.share_at)])]);
}
