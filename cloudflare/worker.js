// Pages are served without this file. It does two things: it sends videos in parts, and every 3 hours it asks the database one real question,
// so a free project is not paused for low use.

const facts = async (env) => (await env.PAGES.fetch('https://pages/connection.json')).json();       // made by the build

/** iPhones play a video only when they can ask for a part of it, and Cloudflare always sends the whole file. */
async function part(req, env) {
  const [all, { videos }] = await Promise.all([env.PAGES.fetch(new Request(req.url, { method: req.method })), facts(env)]), size = videos[new URL(req.url).pathname], head = new Headers(all.headers);
  if (all.status !== 200 || !size) return all;
  head.set('accept-ranges', 'bytes');
  const m = req.headers.get('range')?.match(/^bytes=(\d*)-(\d*)$/), same = req.headers.get('if-range');
  if (!m || !(m[1] || m[2]) || (same && same !== head.get('etag'))) return new Response(all.body, { headers: head });
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (from > to) { await all.body?.cancel(); return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } }); }
  head.set('content-range', `bytes ${from}-${to}/${size}`); head.set('content-length', String(to - from + 1));
  if (!all.body || (from === 0 && to === size - 1)) return new Response(all.body, { status: 206, headers: head });
  const read = all.body.getReader(); let at = 0;
  const body = new ReadableStream({
    async pull(out) {
      for (;;) {
        const { done, value } = await read.read();
        if (done) return out.close();
        const a = Math.max(from - at, 0), b = Math.min(to + 1 - at, value.length); at += value.length;
        if (a < b) out.enqueue(value.subarray(a, b));
        if (at > to) { await read.cancel(); return out.close(); }
        if (a < b) return;
      }
    },
    cancel: () => read.cancel(),
  });
  // only with this stream Cloudflare tells the length of a part
  return new Response(globalThis.FixedLengthStream ? body.pipeThrough(new FixedLengthStream(to - from + 1)) : body, { status: 206, headers: head });
}

export default {
  fetch: (req, env) => req.headers.has('range') || new URL(req.url).pathname.endsWith('.mp4') ? part(req, env) : env.PAGES.fetch(req),
  async scheduled(_, env) {
    const { url, key } = await facts(env);
    const r = await fetch(url + '/rest/v1/rpc/public_events', { method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: '{}' });
    if (!r.ok) throw new Error('The database did not answer: ' + r.status);          // shown in Cloudflare under Logs
  },
};
