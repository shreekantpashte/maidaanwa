// Pages are served without this file. It only asks the database one real question every 3 hours, so a free project is not paused for low use.
export default {
  fetch: (req, env) => env.PAGES.fetch(req),
  async scheduled(_, env) {
    const { url, key } = await (await env.PAGES.fetch('https://pages/connection.json')).json();
    const r = await fetch(url + '/rest/v1/rpc/public_events', { method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: '{}' });
    if (!r.ok) throw new Error('The database did not answer: ' + r.status);          // shown in Cloudflare under Logs
  },
};
