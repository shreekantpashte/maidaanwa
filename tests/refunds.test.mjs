// Money back: 7 days, only an unused plan, and the plan stops when the customer asks.
import { PLANS, REFUND_DAYS } from '../src/lib/plans.ts';
import { revenue } from '../src/lib/revenue.ts';
import { db, finish, no, ok, ORG, OTHER, rpc } from './kit.mjs';
const A = '00000000-0000-0000-0000-000000000009'; await db.exec(`insert into auth.users values ('${A}'); insert into admins values ('${A}')`);
await rpc(A, 'save_payment', { p_upi: 'boss@upi', p_payee: 'Boss', p_contact: '' });
let n = 400000000000; const orders = () => rpc(ORG, 'my_plans').then((p) => p.orders), order = async (id) => (await orders()).find((o) => o.id === id);
const buy = async (yes = true, more = {}) => { await rpc(ORG, 'place_order', { p_service: 'score', p_utr: String(++n), ...more }); const { id } = (await orders())[0]; if (yes) await rpc(A, 'decide_order', { p_order: id, p_ok: true }); return id; };
const ask = (id, uid = ORG) => rpc(uid, 'ask_refund', { p_order: id }), back = (id, utr = String(++n), uid = A) => rpc(uid, 'refund_order', { p_order: id, p_utr: utr }), days = (id, d) => db.exec(`update orders set decided_at = now() - interval '${d} days' where id = ${id}`);

const a = await buy(true, { p_terms: '2026-12-25' }), b = await buy(); ok((await order(a)).terms === '2026-12-25' && (await order(b)).terms === null, 'remembers the terms; the old website still works');
await days(a, REFUND_DAYS + .01); await no(ask(a), 'within 7 days'); await days(a, REFUND_DAYS - .01); await no(ask(a, OTHER), 'within 7 days'); await no(ask(a, null), 'permission'); await ask(a);
const book = await rpc(ORG, 'create_scorebook', { p_name: 'My Book' }), live = (code) => rpc(ORG, 'save_tournament', { p_code: code, p: { status: 'live' } });
await ask(b); await no(live(book), 'needs a plan');                                                     // asked back, so not usable
const before = (await order(b)).decided_at; await rpc(A, 'decide_order', { p_order: b, p_ok: true }); ok((await order(b)).decided_at === before, 'kept, without a new year');
await live(book); await no(ask(b), 'before the plan is used');
await no(back(a, '123'), '12-digit'); await no(back(a, null), '12-digit'); await no(back(a, undefined, ORG), 'Only the site owner'); await back(a, '9999 8888 7777'); await no(back(a), 'cannot be refunded'); await no(rpc(A, 'decide_order', { p_order: a, p_ok: true }), 'money was returned');
ok((await order(a)).status === 'refunded' && (await order(a)).refund_utr === '999988887777', 'the customer sees the reference');
const c = await buy(false); await ask(c); await no(ask(c), 'within 7 days'); const all = await rpc(A, 'admin_orders'); ok(all[0].id === c, 'requests come first');
const r = revenue(all); ok(r.total.sum === PLANS[2].price && r.returned.sum === PLANS[2].price && r.asked.count === 1 && r.waiting.count === 0, JSON.stringify(r));     // c was never approved: not money yet
await back(b); ok((await rpc(ORG, 'my_plans')).can.score === 0, 'a used plan can be refunded by the owner after a fault');
finish();
