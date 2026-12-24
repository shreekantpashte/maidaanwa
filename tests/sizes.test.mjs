import { autoRules } from '../src/lib/rules.ts';
import { finish, no, ok, ORG, rpc, setup } from './kit.mjs';

// ── groups A to J and automatic prices
{
  const { code } = await setup(2, 'ABC');
  const add = (grp) => rpc(ORG, 'add_players', { p_code: code, p_players: [{ name: 'New ' + grp, grp }] });
  await no(add('J'), 'only 3 groups');
  await rpc(ORG, 'save_rules', { p_code: code, p: autoRules(1000, 15, 10) });
  await add('J');
  await no(add('K'), 'grp_check');
  await no(rpc(ORG, 'save_rules', { p_code: code, p: autoRules(1000, 15, 9) }), 'group you are removing');
  await no(rpc(ORG, 'save_rules', { p_code: code, p: { squad: 16 } }), 'squad_check');
  await no(rpc(ORG, 'save_rules', { p_code: code, p: { squad: 5 } }), 'squad_check');
  await no(rpc(ORG, 'save_rules', { p_code: code, p: { bases: Array(11).fill(50) } }), 'bases_check');
  await no(rpc(ORG, 'save_rules', { p_code: code, p: { bases: [50, null, 50, 50, 50, 50, 50, 50, 50, 50] } }), 'bases_check');
  const many = await setup(2, 'A'.repeat(31));
  await no(rpc(ORG, 'start_auction', { p_code: many.code, p_practice: true }), 'at most 15 players');
}
// every size the organiser can choose is accepted by the database
{
  const { code } = await setup(2, '');
  for (const purse of [100, 370, 1000]) for (let squad = 6; squad <= 15; squad++) for (let g = 1; g <= 10; g++) await rpc(ORG, 'save_rules', { p_code: code, p: autoRules(purse, squad, g) });
  const b = autoRules(1000, 15, 10).bases;
  ok(b.length === 10 && b.every((x, i) => !i || x < b[i - 1]), 'ten groups, ten different prices');
}
finish();
