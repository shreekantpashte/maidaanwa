// The revenue report of the site owner, from the list of payments. Approved payments are money, until it is sent back.
import { PLANS } from './plans.ts';
export type Payment = { id: number; service: string; amount: number; utr: string; status: string; auction: string | null; tournament: string | null; created_at: string; decided_at?: string | null; email?: string; refunded_at?: string | null; refund_utr?: string | null };
const month = (at: string) => new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
const sum = (list: Payment[]) => list.reduce((n, o) => n + o.amount, 0);

export function revenue(all: Payment[]) {
  // money that a customer wants back still counts until it is sent back
  const asked = all.filter((o) => o.status === 'refund_asked'), paid = all.filter((o) => o.status === 'approved' || (o.status === 'refund_asked' && o.decided_at)), when = (o: Payment) => month(o.decided_at ?? o.created_at);
  const line = (list: Payment[]) => ({ count: list.length, sum: sum(list) });
  return {
    total: line(paid), waiting: line(all.filter((o) => o.status === 'pending')), refused: line(all.filter((o) => o.status === 'rejected')),
    asked: line(asked), returned: line(all.filter((o) => o.status === 'refunded')),
    unused: line(paid.filter((o) => !o.auction && !o.tournament)), customers: new Set(paid.map((o) => o.email)).size,
    plans: PLANS.map((p) => ({ name: p.name, ...line(paid.filter((o) => o.service === p.id)) })),
    months: [...new Set(paid.map(when))].sort().reverse().map((m) => ({ month: m, plans: PLANS.map((p) => sum(paid.filter((o) => when(o) === m && o.service === p.id))), ...line(paid.filter((o) => when(o) === m)) })),
  };
}
/** For Excel. A cell that starts like a formula gets an apostrophe. */
export function paymentsCsv(all: Payment[]) {
  const cell = (x: unknown) => { const s = String(x ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? "'" : '') + s.replace(/"/g, '""')}"`; }, day = (at?: string | null) => at ? new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : '';
  return '\ufeff' + [['Payment', 'Sent on', 'Decided on', 'Plan', 'Rupees', 'State', 'UTR', 'Customer', 'Auction', 'Tournament', 'Returned on', 'Refund UTR'], ...all.map((o) => [o.id, day(o.created_at), day(o.decided_at), PLANS.find((p) => p.id === o.service)?.name ?? o.service, o.amount, o.status, `UTR ${o.utr}`, o.email, o.auction, o.tournament, day(o.refunded_at), o.refund_utr && `UTR ${o.refund_utr}`])].map((r) => r.map(cell).join(',')).join('\r\n');
}
