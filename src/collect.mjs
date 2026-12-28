import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import { feedText, pageText } from './article.mjs';
import { feedProblem } from './config.mjs';
import { plain, text } from './text.mjs';

export { plain };

const MAX_BYTES = 3_000_000;
export const WHOLE = 500; // with fewer characters than this, it isn't a whole article. Some press releases are this short
const SUMMARY = 2500; // the longest feed description the AI gets when a source gives only that
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#', processEntities: true, htmlEntities: true, isArray: (n) => ['item', 'entry', 'link'].includes(n) });
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);

export function cleanLink(href, base) {
  try {
    const u = new URL(href, base);
    if (!/^https?:$/.test(u.protocol)) return null;
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|mc_)/i.test(k)) u.searchParams.delete(k);
    u.hash = '';
    return u.href;
  } catch { return null; }
}

/** Reads RSS 2.0, RSS 1.0 (RDF) and Atom. */
export function parseFeed(xml, source) {
  const d = parser.parse(xml);
  const rows = arr(d.rss?.channel).flatMap((c) => arr(c?.item)).concat(arr(d['rdf:RDF']?.item), arr(d.feed?.entry));
  if (!rows.length && !d.rss && !d['rdf:RDF'] && !d.feed) throw new Error('this is not an RSS or Atom feed');
  const out = [];
  for (const r of rows) {
    const links = arr(r.link);
    const alt = links.find((l) => typeof l === 'object' && (!l['@rel'] || l['@rel'] === 'alternate')) ?? links[0];
    const url = cleanLink(typeof alt === 'object' ? alt['@href'] ?? text(alt) : text(alt) || (/^https?:/.test(text(r.guid)) ? text(r.guid) : ''), source.feed);
    const title = plain(r.title, 300);
    const when = new Date(text(r.pubDate ?? r['dc:date'] ?? r.published ?? r.updated).replace(/\bEDT\b/, '-0400').replace(/\bEST\b/, '-0500'));
    if (!url || !title || feedProblem(url.replace(/^http:/, 'https:'))) continue;
    if (/^replace/.test(text(r['arxiv:announce_type']))) continue; // a new version of an old paper
    const short = r.description ?? r.summary ?? r['content:encoded'] ?? r.content, full = source.text === 'feed' ? feedText(text(r['content:encoded'] ?? r.content ?? r.description)) : '';
    const author = plain(r['dc:creator'] ?? (r.author && typeof r.author === 'object' ? arr(r.author)[0]?.name : r.author), 120);
    out.push({ id: crypto.createHash('sha256').update(url).digest('hex').slice(0, 8), source: source.id, source_name: source.name, lang: source.lang ?? 'en', title, url, published: Number.isNaN(+when) ? null : when.toISOString(), excerpt: plain(short), text: full || plain(short, SUMMARY), whole: full.length >= WHOLE, ...(author ? { author } : {}), ...(source.topics ? { topics: source.topics } : {}) });
  }
  return out;
}

/** Reads one public address, with limits on time and size. `ok` says whether the address it ended on is allowed. */
async function get(url, accept, ok, tries = 2) {
  for (let n = 1; ; n++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'airi-news/0.1 (feed reader)', accept }, signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`the site answered ${res.status}`);
      const moved = ok(res.url);
      if (moved) throw new Error(`it moved to an address that ${moved}`);
      const parts = []; let size = 0;
      for await (const c of res.body) { size += c.length; if (size > MAX_BYTES) throw new Error('it is larger than 3 MB'); parts.push(c); }
      return Buffer.concat(parts).toString('utf8');
    } catch (e) {
      if (n >= tries || /^the site answered 4/.test(e.message)) throw new Error(e.cause?.code ?? e.message);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

export const readFeed = async (source) => parseFeed(await get(source.feed, 'application/rss+xml, application/atom+xml, application/xml, text/xml', feedProblem), source);

const site = (url) => new URL(url).hostname.replace(/^www\./, '');
/** The full text of an article page. Only for sources marked `text: page`, and only on the source's own site. */
export async function readPage(item, source) {
  const allowed = (url) => feedProblem(url) ?? (site(url) === site(source.feed) || site(url).endsWith('.' + site(source.feed)) ? null : "is not on the source's own site");
  const bad = allowed(item.url);
  if (bad) throw new Error(`its address ${bad}`);
  return pageText(await get(item.url, 'text/html', allowed));
}

/** Links that were already published in the last two weeks, so a story isn't shown twice. */
export function alreadyPublished(root, date, days = 14) {
  const urls = new Set();
  for (let i = 1; i <= days; i++) {
    const d = new Date(Date.parse(date) - i * 864e5).toISOString().slice(0, 10);
    const dir = path.join(root, 'news', ...d.split('-'));
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) if (/^[a-z-]+\.json$/i.test(f) && f !== 'run.json') for (const s of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).stories ?? []) for (const x of s.sources) urls.add(x.url);
  }
  return urls;
}

export async function collect(cfg, { date, now = new Date(), hoursBack = cfg.site.hours_back }) {
  const failed = []; const results = [];
  const queue = [...cfg.sources];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let s; (s = queue.shift());) {
      try { results.push({ s, items: await readFeed(s) }); } catch (e) { failed.push({ source: s.id, why: e.message }); }
    }
  }));
  if (results.length < cfg.sources.length / 2) throw new Error(`Only ${results.length} of ${cfg.sources.length} sources answered, so this run stops:\n- ` + failed.map((f) => `${f.source}: ${f.why}`).join('\n- '));
  const from = +now - hoursBack * 36e5, quiet = Math.min(from, +now - cfg.site.quiet_days_back * 864e5), old = alreadyPublished(cfg.root, date), seen = new Set();
  results.sort((a, b) => cfg.sources.indexOf(a.s) - cfg.sources.indexOf(b.s));
  // A source with little news in this period may also bring its newest older stories, so a quiet day still fills a page.
  const lists = results.map(({ s, items }) => items
    .filter((i) => i.published && +new Date(i.published) >= quiet && +new Date(i.published) <= +now + 36e5 && !old.has(i.url))
    .sort((a, b) => b.published.localeCompare(a.published))
    .filter((i, n) => +new Date(i.published) >= from || n < cfg.site.min_per_source).slice(0, s.max_items ?? 40)
    .filter((i) => !seen.has(i.id) && seen.add(i.id)));
  // One from each source in turn, so a busy feed can't push the others out.
  const items = [];
  for (let i = 0; items.length < cfg.site.max_candidates && lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length && items.length < cfg.site.max_candidates) items.push(l[i]);
  return { date, collected_at: now.toISOString(), hours_back: hoursBack, sources_ok: results.length, sources_failed: failed, items };
}
