// Partner codes, packages and gift links: who gets which discount, share and event, and that nothing is counted twice.
import { OFF, PACKS, PLANS, SHARE } from '../src/lib/plans.ts';
import { db, finish, no, ok, ORG, OTHER, rpc } from './kit.mjs';
const id = (n) => '00000000-0000-0000-0000-00000000000' + n, A = id(9), TURF = id(3), CLUB = id(4), NEW = id(5);
await db.exec(`insert into auth.users values ${[A, TURF, CLUB, NEW].map((u) => `('${u}', '${u.slice(-1)}@x')`)}; insert into admins values ('${A}')`);
const one = async (sql) => Object.values((await db.query(sql)).rows[0])[0];
for (const p of [...PLANS, ...PACKS]) ok(await one(`select price_of('${p.id}')`) === p.price, 'price of ' + p.id);
for (const p of PLANS) ok(await one(`select off_of('${p.id}')`) === OFF[p.id] && await one(`select share_of('${p.id}')`) === SHARE[p.id], 'discount and share of ' + p.id);
await rpc(A, 'save_payment', { p_upi: 'boss@upi', p_payee: 'Boss', p_contact: '' });
let n = 500000000000;
const buy = async (uid, service, code, yes = true) => { await rpc(uid, 'place_order', { p_service: service, p_utr: String(++n), p_code: code }); const o = (await rpc(uid, 'my_plans')).orders[0]; if (yes) await rpc(A, 'decide_order', { p_order: o.id, p_ok: true }); return o; };
const join = (uid, name, more = {}) => rpc(uid, 'join_partner', { p_name: name, p_kind: 'turf', p_area: 'Thane', p_phone: '+91 98765 43210', p_upi: 'turf@upi', ...more }), mine = (uid = TURF) => rpc(uid, 'my_partner'), row = async (name) => (await rpc(A, 'admin_partners')).find((w) => w.name === name);
const publish = async (uid) => { const c = await rpc(uid, 'create_tournament', { p_name: 'Some Cup' }); await rpc(uid, 'save_tournament', { p_code: c, p: { status: 'live' } }); return c; };

// joining: the code works only after the site owner says yes
await no(join(null, 'Green Turf'), 'permission'); await no(join(TURF, 'Green Turf', { p_phone: '12' }), 'partner_phone'); await no(join(TURF, 'Green Turf', { p_upi: 'x' }), 'partner_upi'); await join(TURF, 'Green Turf');
const code = await one('select code from partners'); ok((await mine()).partner.code === null && (await mine()).partner.phone === '9876543210', 'code is hidden until approved');
ok(await rpc(ORG, 'check_code', { p_code: code }) === null, 'not yet'); await no(buy(ORG, 'full', code), 'code does not work');
const w = (await row('Green Turf')).id; await no(rpc(TURF, 'decide_partner', { p_partner: w, p_ok: true }), 'Only the site owner'); await rpc(A, 'decide_partner', { p_partner: w, p_ok: true });
ok((await mine()).partner.code === code && (await rpc(ORG, 'check_code', { p_code: code.toLowerCase() })).name === 'Green Turf', 'approved'); await no(join(TURF, 'Better Name'), 'Contact us to change'); await join(TURF, 'Green Turf', { p_area: 'Mulund' });

// a sale with the code
await no(buy(TURF, 'full', code), 'your own partner code'); await no(buy(ORG, 'pack3', code), 'not for a package'); await no(buy(ORG, 'full', 'NOPE'), 'does not work');
const o = await buy(ORG, 'full', ` ${code.toLowerCase()} `); ok(o.amount === 1999 - OFF.full && !('share' in o) && !('partner' in o), 'discount; the customer does not see the share');
const all = await rpc(A, 'admin_orders'); ok(all[0].partner === 'Green Turf' && all[0].share === 300, 'the site owner sees the partner');
let s = await row('Green Turf'); ok(s.wait === 300 && s.due === 0, 'nothing due before the plan is used'); await no(rpc(A, 'pay_partner', { p_partner: w, p_sum: 300, p_utr: '111122223333' }), 'amount changed');
await publish(ORG); s = await row('Green Turf'); ok(s.wait === 0 && s.due === 300 && (await mine()).sales[0].state === 'due', 'due');
const r = await buy(OTHER, 'score', code); await rpc(OTHER, 'ask_refund', { p_order: r.id }); ok((await row('Green Turf')).wait === 0 && (await mine()).sales.length === 1, 'no share for a refund');
await no(rpc(TURF, 'pay_partner', { p_partner: w, p_sum: 300, p_utr: '111122223333' }), 'Only the site owner'); await no(rpc(A, 'pay_partner', { p_partner: w, p_sum: 300, p_utr: '1' }), '12-digit');
await rpc(A, 'pay_partner', { p_partner: w, p_sum: 300, p_utr: '1111 2222 3333' }); s = await row('Green Turf'); ok(s.due === 0 && s.paid === 300 && (await mine()).sales[0].utr === '111122223333', 'paid once'); await no(rpc(A, 'pay_partner', { p_partner: w, p_sum: 300, p_utr: '111122223333' }), 'amount changed');

// a package: one payment, three events
const p = await buy(CLUB, 'pack3'), plans = (uid) => rpc(uid, 'my_plans'), events = async (uid = CLUB) => (await mine(uid)).events, gift = (uid, i, who = 'Rahul') => rpc(uid, 'gift_event', { p_order: i, p_for: who }), take = (uid, g) => rpc(uid, 'take_gift', { p_gift: g });
ok((await plans(CLUB)).can.auction === 3 && (await plans(CLUB)).can.tournament === 3 && (await events()).length === 3, 'three events, the package itself is not a fourth'); ok((await rpc(A, 'admin_orders')).filter((x) => x.amount === 0).length === 0, 'events are not payments');
let [e1, e2] = await events(); await no(rpc(CLUB, 'ask_refund', { p_order: e1.id }), 'no payment to change'); await no(rpc(A, 'refund_order', { p_order: e1.id, p_utr: '999988887777' }), 'no payment to change');
await no(gift(OTHER, e1.id), 'already used or given'); await no(gift(ORG, o.id), 'already used or given');     // not my event; not a free one
const g1 = await gift(CLUB, e1.id); ok((await plans(CLUB)).can.auction === 2 && (await events())[0].state === 'link' && (await events())[0].for === 'Rahul', 'given away: I cannot use it');
await no(rpc(CLUB, 'ask_refund', { p_order: p.id }), 'used or given away'); await no(rpc(A, 'decide_order', { p_order: p.id, p_ok: false }), 'used or given away');
await no(take(null, g1), 'permission'); await no(take(CLUB, g1), 'own gift link'); await gift(CLUB, e1.id, null); await no(take(NEW, g1), 'not valid'); ok((await plans(CLUB)).can.auction === 3, 'taken back');
const g2 = await gift(CLUB, e1.id, 'Asha'); ok(await take(NEW, g2) === 'a partner', 'taken'); await no(take(OTHER, g2), 'already used'); await no(gift(CLUB, e1.id, null), 'already took');
const got = (await plans(NEW)).orders[0]; ok(got.giver === 'a partner' && got.note === null && !('gift' in got) && !('giver_id' in got), 'the organiser does not see the note'); await no(gift(NEW, got.id), 'already used or given'); await no(rpc(NEW, 'ask_refund', { p_order: got.id }), 'no payment to change');
await publish(NEW); await no(publish(NEW), 'needs a plan'); ok((await events())[0].state === 'used', 'the giver sees that it is used');
await publish(CLUB); await publish(CLUB); await no(publish(CLUB), 'needs a plan'); ok((await events()).every((x) => x.state === 'used') && e2, 'three events and no more');
ok((await rpc(CLUB, 'help_list')).areas.length === 3, 'the package keeps help and guides open'); await rpc(CLUB, 'create_auction', { p_name: 'Next season' });

// a package that is not touched can go back; its events stop at once
const q = await buy(OTHER, 'pack6'), e = await events(OTHER); ok(e.length === 6, 'six'); await rpc(OTHER, 'ask_refund', { p_order: q.id }); ok((await plans(OTHER)).can.auction === 0 && (await events(OTHER)).length === 0, 'stopped'); await no(gift(OTHER, e[0].id), 'already used or given');
await rpc(A, 'decide_order', { p_order: q.id, p_ok: true }); ok((await events(OTHER)).length === 6, 'kept: still six'); await gift(OTHER, e[0].id); const old = (await events(OTHER))[0].gift; await db.exec(`update orders set decided_at = now() - interval '366 days' where owner_id = '${OTHER}' or giver_id = '${OTHER}'`); await no(take(NEW, old), 'not valid'); await no(gift(OTHER, e[1].id), 'year is over');

// a free event for a partner
await no(rpc(TURF, 'grant_event', { p_partner: w }), 'Only the site owner'); await rpc(A, 'grant_event', { p_partner: w }); const [f] = await events(TURF); ok(await take(ORG, await gift(TURF, f.id)) === 'Green Turf', 'shows who gave it');
await rpc(A, 'decide_partner', { p_partner: w, p_ok: false }); await no(buy(ORG, 'full', code), 'does not work'); await no(join(TURF, 'Green Turf'), 'closed'); await no(rpc(A, 'grant_event', { p_partner: w }), 'Approve this partner');
await no(db.transaction(async (tx) => { await tx.exec('set local role authenticated'); await tx.query('select * from partners'); }), 'permission denied'); await no(rpc(ORG, 'place_order', { p_service: 'full', p_utr: ' ' }), '12-digit');
finish();
