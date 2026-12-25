// Practice database on your own computer: the real schema.sql, no Supabase needed. Data is lost when it stops.
// "npm run dev" without .env signs in as its test organiser with one click.
import { createServer } from 'http';
import { existsSync, readFileSync } from 'fs';
import { makeDb } from './db.mjs';
const { db, rpc } = await makeDb();
await db.exec(`insert into auth.users values ('00000000-0000-0000-0000-000000000001', 'test'), ('00000000-0000-0000-0000-000000000002', 'helper'), ('00000000-0000-0000-0000-000000000003', 'partner')`);
if (process.argv.includes('--demo')) await (await import('./demo.mjs')).demo(db, rpc, process.argv.includes('--fast'));
const own = new URL('../private/', import.meta.url);            // paid help and guides: only on the owner's computer
if (existsSync(new URL('help.sql', own))) await db.exec(readFileSync(new URL('help.sql', own), 'utf8'));
createServer(async (req, res) => {
  const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }); res.end(JSON.stringify(body)); };
  if (req.method === 'OPTIONS') return send(200, {});
  const who = req.headers.authorization?.match(/tok-([0-9a-f-]{36})/)?.[1], guide = req.url.match(/^\/storage\/v1\/object\/(?:authenticated\/)?guides\/(auction|tournament|score)-guide\.pdf/)?.[1];
  if (guide) {
    if (!who || !(await rpc(who, 'help_list')).areas.includes(guide)) return send(400, { message: 'Object not found' });
    res.writeHead(200, { 'content-type': 'application/pdf', 'access-control-allow-origin': '*' }); return res.end(readFileSync(new URL(guide + '-guide.pdf', own)));
  }
  const fn = req.url.match(/^\/rest\/v1\/rpc\/(\w+)$/)?.[1];
  if (!fn) return send(404, { message: 'not in the practice server' });
  let body = '';
  for await (const c of req) body += c;
  try { send(200, await rpc(who, fn, JSON.parse(body || '{}'))); }
  catch (e) { send(400, { message: e.message }); }
}).listen(54321, '127.0.0.1', () => console.log('Practice database on http://localhost:54321'));

export { db, rpc };
