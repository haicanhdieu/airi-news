import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const LANGUAGES = { vi: 'Vietnamese', en: 'English', ja: 'Japanese', fr: 'French', de: 'German', es: 'Spanish', ko: 'Korean', zh: 'Chinese' };

export const STORY_ID = /^\d{4}-\d{2}-\d{2}-[0-9a-f]{8}$/;

/** A feed address must be public https. NEWS_ALLOW_LOCAL=1 lets the tests use a server on this machine. */
export function feedProblem(url) {
  let u;
  try { u = new URL(url); } catch { return 'is not a web address'; }
  const host = u.hostname.toLowerCase();
  const local = host === 'localhost' || /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/.test(host) || !host.includes('.');
  if (local) return process.env.NEWS_ALLOW_LOCAL === '1' ? null : 'points to a private address';
  if (u.protocol !== 'https:') return 'must start with https://';
  if (host.endsWith('.vn')) return 'is a Vietnamese site, which this public site may not carry';
  return null;
}

export function checkConfig({ topics, sources, site, llm, hidden }) {
  const bad = [];
  const ids = new Set();
  const list = topics?.topics;
  if (!Array.isArray(list) || !list.some((t) => t.active !== false)) bad.push('topics.yml: at least one active topic is needed');
  for (const t of list ?? []) {
    if (!/^[a-z0-9-]+$/.test(t.id ?? '')) bad.push(`topics.yml: "${t.id}" is not a valid id (use a-z, 0-9 and -)`);
    if (ids.has(t.id)) bad.push(`topics.yml: the id "${t.id}" is used twice`);
    ids.add(t.id);
    if (!t.about && !t.name) bad.push(`topics.yml: "${t.id}" needs a name or a description`);
    if (!(Number.isInteger(t.max_stories) && t.max_stories > 0)) bad.push(`topics.yml: "${t.id}" needs max_stories, a whole number above 0`);
  }
  const seen = new Set();
  for (const s of sources?.sources ?? []) {
    if (!/^[a-z0-9-]+$/.test(s.id ?? '')) bad.push(`sources.yml: "${s.id}" is not a valid id`);
    if (seen.has(s.id)) bad.push(`sources.yml: the id "${s.id}" is used twice`);
    seen.add(s.id);
    if (!s.name) bad.push(`sources.yml: "${s.id}" needs a name`);
    const p = feedProblem(s.feed);
    if (p) bad.push(`sources.yml: the feed of "${s.id}" ${p}`);
    if (!['cleared', 'unchecked'].includes(s.terms)) bad.push(`sources.yml: "${s.id}" needs terms: cleared or unchecked`);
    if (s.text !== undefined && !['feed', 'page'].includes(s.text)) bad.push(`sources.yml: "${s.id}": text must be feed or page, or left out`);
    if (s.max_stories !== undefined && !(Number.isInteger(s.max_stories) && s.max_stories > 0)) bad.push(`sources.yml: "${s.id}": max_stories must be a whole number above 0`);
    if (s.licence !== undefined && !(s.licence?.name && /^https:\/\//.test(s.licence?.url ?? ''))) bad.push(`sources.yml: "${s.id}": licence needs a name and an https url`);
    for (const t of s.topics ?? []) if (!ids.has(t)) bad.push(`sources.yml: "${s.id}" names the unknown topic "${t}"`);
  }
  if (!(sources?.sources ?? []).some((s) => s.active !== false && s.terms === 'cleared')) bad.push('sources.yml: no active source with terms: cleared');
  if (!Array.isArray(site?.languages) || !site.languages.length) bad.push('site.yml: at least one language is needed');
  for (const l of site?.languages ?? []) if (!/^[a-z]{2}(-[A-Za-z]+)?$/.test(l)) bad.push(`site.yml: "${l}" is not a language code`);
  if (!['neutral', 'simple', 'brief'].includes(site?.tone)) bad.push('site.yml: tone must be neutral, simple or brief');
  if (!/^0[678]:00$/.test(site?.ready_by ?? '')) bad.push('site.yml: ready_by must be 06:00, 07:00 or 08:00');
  for (const k of ['max_stories', 'aim_stories', 'min_stories']) if (site?.[k] !== undefined && !(Number.isInteger(site[k]) && site[k] > 0)) bad.push(`site.yml: ${k} must be a whole number above 0`);
  if (site?.aim_stories > (site?.max_stories ?? 15)) bad.push('site.yml: aim_stories is above max_stories');
  for (const d of site?.days ?? []) if (!DAYS.includes(d)) bad.push(`site.yml: "${d}" is not a day (use mon to sun)`);
  if (site?.days && !site.days.length) bad.push('site.yml: choose at least one day');
  for (const id of hidden?.stories ?? []) if (!STORY_ID.test(id)) bad.push(`hidden.yml: "${id}" is not a story id`);
  try { new Intl.DateTimeFormat('en', { timeZone: site?.timezone }); } catch { bad.push(`site.yml: unknown time zone "${site?.timezone}"`); }
  for (const p of [llm?.use, ...Object.values(llm?.steps ?? {})]) if (!llm?.profiles?.[p]) bad.push(`llm.yml: there is no profile "${p}"`);
  for (const [n, p] of Object.entries(llm?.profiles ?? {})) {
    if (!['command', 'openai', 'anthropic'].includes(p.type)) bad.push(`llm.yml: profile "${n}" needs type command, openai or anthropic`);
    if (p.api_key || p.key) bad.push(`llm.yml: profile "${n}" holds a key. Remove it, and put the key in an environment variable`);
    if (p.type === 'command' && !(Array.isArray(p.command) && p.command.length)) bad.push(`llm.yml: profile "${n}" needs a command list`);
    if (p.type === 'openai' && (!p.base_url || !p.model)) bad.push(`llm.yml: profile "${n}" needs base_url and model`);
    if (p.type === 'anthropic' && !p.model) bad.push(`llm.yml: profile "${n}" needs model`);
  }
  return bad;
}

/** The settings files as they are written, unchecked. */
export function readConfigFiles(root) {
  const read = (n, missing) => {
    const f = path.join(root, 'config', n);
    if (missing && !fs.existsSync(f)) return missing;
    try { return parse(fs.readFileSync(f, 'utf8')); }
    catch (e) { throw new Error(`config/${n} can't be read: ${e.message}`); }
  };
  return { topics: read('topics.yml'), sources: read('sources.yml'), site: read('site.yml'), llm: read('llm.yml'), hidden: read('hidden.yml', { stories: [] }) };
}

export function loadConfig(root) {
  const c = readConfigFiles(root);
  const bad = checkConfig(c);
  if (bad.length) throw new Error('The settings need fixing:\n- ' + bad.join('\n- '));
  return { root, reader: c.topics.reader || '', topics: c.topics.topics.filter((t) => t.active !== false), sources: c.sources.sources.filter((s) => s.active !== false && s.terms === 'cleared'), site: { max_stories: 15, aim_stories: 10, min_stories: 3, hours_back: 36, quiet_days_back: 7, min_per_source: 4, max_candidates: 120, days: DAYS, ...c.site }, llm: c.llm };
}

/** Date, weekday and clock time in the reader's time zone. */
export function localNow(timezone, now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, day: p.weekday.toLowerCase().slice(0, 3), minutes: Number(p.hour) * 60 + Number(p.minute) };
}

export const editionDir = (date) => path.join('news', ...date.split('-'));
export const localName = (v, lang) => (v && typeof v === 'object' ? v[lang] ?? v.en ?? Object.values(v)[0] : v) ?? '';

/** Is this wake-up inside the window that ends at the ready-by time? The first try is 2 h 13 min before it. */
export function dueNow(site, now = new Date()) {
  const n = localNow(site.timezone, now), end = Number(site.ready_by.split(':')[0]) * 60;
  if (!site.days.includes(n.day)) return [false, 'today is not one of your days'];
  if (n.minutes < end - 133) return [false, 'it is too early'];
  if (n.minutes >= end) return [false, 'it is past the ready-by time'];
  return [true, ''];
}
