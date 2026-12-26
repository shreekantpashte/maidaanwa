// A class styled in global.css also changes every page that uses the same name (it broke the steps on the home page once).
// A new shared name fails here: rename it, or look at the page on a phone and a computer and then add it to the list.
import assert from 'node:assert/strict'; import test from 'node:test'; import { readdirSync, readFileSync } from 'fs';
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const names = (css) => new Set([...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g)].flatMap((m) => [...m[1].matchAll(/\.([a-z][\w-]*)/gi)].map((x) => x[1])));
const SEEN = {
  'layouts/Legal.astro': 'sum',
  'pages/index.astro': 'btn-glass card clock grow home mr muted nav sheet tick top who wrap',
  'pages/organiser/account.astro': 'card',
  'pages/organiser/admin.astro': 'row sheet',
  'pages/organiser/demo.astro': 'icon row',
  'pages/organiser/partner.astro': 'big grow',
  'pages/organiser/pay.astro': 'grow',
  'pages/organiser/records.astro': 'panel scroll stage',
  'pages/partners.astro': 'big btn muted',
  'pages/pricing.astro': 'btn card tag top',
};
test('no new class name is styled both for all pages and inside one page', () => {
  const all = names(read('src/styles/global.css')), found = {};
  for (const f of readdirSync(new URL('../src/', import.meta.url), { recursive: true }).map((x) => x.replaceAll('\\', '/')).filter((x) => x.endsWith('.astro')).sort()) {
    const both = [...names([...read('src/' + f).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n'))].filter((n) => all.has(n)).sort();
    if (both.length) found[f] = both.join(' ');
  }
  assert.deepEqual(found, SEEN);
});
test('the site map has every page that search engines may show, on the right address', () => {
  const site = read('astro.config.mjs').match(/site: '([^']+)'/)[1], map = [...read('public/sitemap.xml').matchAll(/<loc>(.+?)<\/loc>/g)].map((m) => m[1]).sort();
  const pages = readdirSync(new URL('../src/pages/', import.meta.url)).filter((f) => f.endsWith('.astro') && /<Base[^>]* index|<Legal/.test(read('src/pages/' + f))).map((f) => `${site}/${f === 'index.astro' ? '' : f.replace('.astro', '/')}`).sort();
  assert.deepEqual(map, pages); assert.ok(read('public/robots.txt').includes(site + '/sitemap.xml'));
});
