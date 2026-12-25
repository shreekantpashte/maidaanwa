// Plans and payments: who must pay, one payment = one event, and only the site owner approves.
import { PLANS } from '../src/lib/plans.ts';
import { db, finish, no, ok, ORG, OTHER, rpc, setup } from './kit.mjs';
const A = '00000000-0000-0000-0000-000000000009', C = '00000000-0000-0000-0000-000000000008';
await db.exec(`insert into auth.users values ('${A}', 'boss'), ('${C}', 'c'); insert into admins values ('${A}')`);
const buy = async (service, utr, uid = ORG) => { await rpc(uid, 'place_order', { p_service: service, p_utr: utr }); return (await rpc(uid, 'my_plans')).orders[0].id; };
const yes = (id, p_ok = true, uid = A) => rpc(uid, 'decide_order', { p_order: id, p_ok });
const cup = async () => { const c = await rpc(ORG, 'create_tournament', { p_name: 'Some Cup' }); return (status) => rpc(ORG, 'save_tournament', { p_code: c, p: { status } }); };
const go = (code, p_practice = false) => rpc(ORG, 'start_auction', { p_code: code, p_practice });

for (const p of PLANS) ok((await db.query('select price_of($1) p', [p.id])).rows[0].p === (p.ready ? p.price : null), 'same price in the database: ' + p.id);

// off until a UPI ID is saved
const [a1, a2, a3] = [await setup(2, 'AABBBBBCCCCC'), await setup(2, 'AABBBBBCCCCC'), await setup(2, 'AABBBBBCCCCC')].map((x) => x.code);
await go(a1); const t0 = await cup(); await t0('upcoming');
await no(buy('auction', '123456789012'), 'not open yet');

// only the site owner
for (const [fn, args] of [['admin_orders', {}], ['decide_order', { p_order: 1, p_ok: true }], ['save_payment', { p_upi: 'thief@upi', p_payee: 'Thief', p_contact: '' }]]) { await no(rpc(ORG, fn, args), 'Only the site owner'); await no(rpc(null, fn, args), 'permission denied'); }
for (const fn of ['my_plans', 'place_order']) await no(rpc(null, fn, fn === 'my_plans' ? {} : { p_service: 'full', p_utr: '1' }), 'permission denied');
for (const tb of ['admins', 'pay_settings', 'orders']) await no(db.transaction(async (tx) => { await tx.exec('set local role authenticated'); await tx.query(`select * from ${tb}`); }), 'permission denied');
for (const f of ['price_of', 'must_pay', 'use_plan', 'only_admin']) ok(!(await db.query(`select has_function_privilege('authenticated', oid, 'execute') h from pg_proc where proname = '${f}'`)).rows[0].h, f + ' is internal');
await no(rpc(A, 'save_payment', { p_upi: 'not a upi', p_payee: 'Boss', p_contact: '' }), 'upi_check');
await rpc(A, 'save_payment', { p_upi: 'boss@upi', p_payee: 'Boss', p_contact: '' });

// now a plan is needed, but practice is free
await go(a2, true); await rpc(ORG, 'end_practice', { p_code: a2 });
await no(go(a2), 'needs a plan'); ok((await rpc(null, 'auction_state', { p_code: a2 })).auction.status === 'setup', 'nothing changed');
await t0('live'); await t0('completed');               // published before payments opened: still works
const t1 = await cup(), t2 = await cup(); await no(t1('upcoming'), 'needs a plan');

// reference numbers
await no(buy('auction', '12345'), 'utr_check'); await no(buy('score', '123456789012'), 'not on sale'); await no(buy('free', '123456789012'), 'not on sale');
const o1 = await buy('auction', '1234 5678 9012'); await no(buy('auction', '123456789012', OTHER), 'orders_utr');
await no(go(a2), 'needs a plan'); await no(yes(o1, true, ORG), 'Only the site owner');
ok((await rpc(OTHER, 'my_plans')).orders.length === 0, 'others do not see my payments');
await yes(o1, false); await no(go(a2), 'needs a plan'); await yes(o1);

// an auction plan: one auction, no tournament
await no(t1('live'), 'needs a plan'); await go(a2); await no(go(a3), 'needs a plan');
await no(yes(o1, false), 'already used');
// a full plan: one auction and one tournament
await yes(await buy('full', '222222222222'));
ok(JSON.stringify((await rpc(ORG, 'my_plans')).can) === '{"auction":1,"tournament":1}', 'full plan covers both');
await t1('upcoming'); await t1('draft'); await t1('live'); await no(t2('live'), 'needs a plan'); await go(a3);
ok((await rpc(ORG, 'my_plans')).orders[0].amount === 1999, 'the database sets the amount');

// one year: an old unused plan no longer counts, a used one stays used
const old = await buy('full', '555555555555'), days = (n) => db.query(`update orders set decided_at = now() - $1 * interval '1 day' where id = $2`, [n, old]);
await yes(old); await days(367);
ok(JSON.stringify((await rpc(ORG, 'my_plans')).can) === '{"auction":0,"tournament":0}', 'an expired plan covers nothing'); await no(t2('live'), 'needs a plan');
await days(364); const t3 = await cup(); await t3('live'); await days(400); await t3('completed'); await t3('draft'); await t3('live');
const seen = (await rpc(ORG, 'my_plans')).orders[0]; ok(Date.parse(seen.until) < Date.now() && seen.tournament, 'the last day is shown');

// somebody else's payment does not help me; the site owner never pays
await yes(await buy('full', '333333333333', C)); await no(t2('live'), 'needs a plan');
const own = await rpc(A, 'create_tournament', { p_name: 'Own Cup' }); await rpc(A, 'save_tournament', { p_code: own, p: { status: 'live' } });
for (const n of ['444444444441', '444444444442', '444444444443']) await buy('auction', n, C);
await no(buy('auction', '444444444444', C), 'Three payments');
ok((await rpc(A, 'admin_orders')).length === 7 && (await rpc(A, 'admin_orders'))[0].status === 'pending', 'waiting payments come first');
await rpc(A, 'save_payment', { p_upi: '', p_payee: '', p_contact: '' }); await t2('live');   // switched off again
finish();
