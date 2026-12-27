import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import { feedProblem } from './config.mjs';

const MAX_BYTES = 3_000_000;
const EXCERPT = 600;
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#', processEntities: true, htmlEntities: true, isArray: (n) => ['item', 'entry', 'link'].includes(n) });
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const text = (x) => (x == null ? '' : typeof x === 'object' ? text(Array.isArray(x) ? x[0] : x['#']) : String(x));

/** Feed text to one line of plain text. */
export function plain(s, max = EXCERPT) {
  const t = text(s)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (m, n) => (n < 0x110000 ? String.fromCodePoint(n) : ' ')).replace(/&#x([0-9a-f]+);/gi, (m, n) => (parseInt(n, 16) < 0x110000 ? String.fromCodePoint(parseInt(n, 16)) : ' '))
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&(apos|#39);/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 40)) + '…';
}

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
    out.push({ id: crypto.createHash('sha256').update(url).digest('hex').slice(0, 8), source: source.id, source_name: source.name, lang: source.lang ?? 'en', title, url, published: Number.isNaN(+when) ? null : when.toISOString(), excerpt: plain(r.description ?? r.summary ?? r['content:encoded'] ?? r.content), ...(source.topics ? { topics: source.topics } : {}) });
  }
  return out;
}

export async function readFeed(source, tries = 2) {
  for (let n = 1; ; n++) {
    try {
      const res = await fetch(source.feed, { headers: { 'user-agent': 'airi-news/0.1 (feed reader)', accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' }, signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`the site answered ${res.status}`);
      const moved = feedProblem(res.url);
      if (moved) throw new Error(`the feed moved to an address that ${moved}`);
      const parts = []; let size = 0;
      for await (const c of res.body) { size += c.length; if (size > MAX_BYTES) throw new Error('the feed is larger than 3 MB'); parts.push(c); }
      return parseFeed(Buffer.concat(parts).toString('utf8'), source);
    } catch (e) {
      if (n >= tries || /^the site answered 4/.test(e.message)) throw new Error(e.cause?.code ?? e.message);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

/** Links that were already published in the last days, so a story isn't shown twice. */
export function alreadyPublished(root, date, days = 4) {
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
  const from = +now - hoursBack * 36e5, old = alreadyPublished(cfg.root, date), seen = new Set();
  results.sort((a, b) => cfg.sources.indexOf(a.s) - cfg.sources.indexOf(b.s));
  const lists = results.map(({ s, items }) => items
    .filter((i) => i.published && +new Date(i.published) >= from && +new Date(i.published) <= +now + 36e5 && !old.has(i.url))
    .sort((a, b) => b.published.localeCompare(a.published)).slice(0, s.max_items ?? 40)
    .filter((i) => !seen.has(i.id) && seen.add(i.id)));
  // One from each source in turn, so a busy feed can't push the others out.
  const items = [];
  for (let i = 0; items.length < cfg.site.max_candidates && lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length && items.length < cfg.site.max_candidates) items.push(l[i]);
  return { date, collected_at: now.toISOString(), hours_back: hoursBack, sources_ok: results.length, sources_failed: failed, items };
}
