// Shared by the auction tests: a fresh database with the real schema, and helpers. Each test file runs by itself, all at the same time.
import { makeDb } from './db.mjs';
export const { db, rpc } = await makeDb();
let fails = 0;
export const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };
export const no = async (p, msg) => { try { await p; ok(false, 'should fail: ' + msg); } catch (e) { ok(e.message.includes(msg), `${msg} / got: ${e.message}`); } };
export const ORG = '00000000-0000-0000-0000-000000000001', OTHER = '00000000-0000-0000-0000-000000000002';
await db.exec(`insert into auth.users values ('${ORG}'), ('${OTHER}')`);
export const state = (code) => rpc(null, 'auction_state', { p_code: code });
export const timeUp = () => db.exec(`update lots set ends_at = clock_timestamp() - interval '1 second' where status = 'open'`);

export async function setup(nTeams, groups, rules) {
  const code = await rpc(ORG, 'create_auction', { p_name: 'Test auction' });
  if (rules) await rpc(ORG, 'save_rules', { p_code: code, p: rules });
  for (let i = 1; i <= nTeams; i++) await rpc(ORG, 'add_team', { p_code: code, p_name: `Team ${i}`, p_captain: `Captain ${i}` });
  await rpc(ORG, 'add_players', { p_code: code, p_players: [...groups].map((grp, i) => ({ name: `Player ${i + 1}`, grp, role: 'Batter' })) });
  const links = await rpc(ORG, 'team_links', { p_code: code });
  const teams = Object.keys(links).map(Number).sort((a, b) => a - b), keys = {};
  const { version } = (await state(code)).auction;
  for (const t of teams) keys[t] = await rpc(null, 'accept_rules', { p_token: links[t], p_version: version });
  return { code, teams, keys, links };
}

export const finish = () => { console.log(fails ? `${fails} FAILED` : 'ALL OK'); process.exit(fails ? 1 : 0); };
