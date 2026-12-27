import fs from 'node:fs';
import path from 'node:path';
import { LANGUAGES, localName } from './config.mjs';

const MAX_WORDS = { neutral: 60, simple: 60, brief: 35 };
const TONE = { neutral: 'Tone: neutral and factual.', simple: 'Tone: plain everyday words and short sentences. Explain any technical term in a few words.', brief: 'Tone: as short as possible. One or two short sentences for the summary.' };
const language = (l) => LANGUAGES[l] ?? `the language with code ${l}`;
const fail = (list) => { if (list.length) throw new Error(list.slice(0, 8).join('; ')); };
const words = (s) => s.trim().split(/\s+/).length;
const fill = (root, name, v) => fs.readFileSync(path.join(root, 'prompts', name + '.md'), 'utf8').replace(/\{\{(\w+)\}\}/g, (m, k) => v[k] ?? '').replace(/\n{3,}/g, '\n\n').trim();
const material = (i) => ({ item: i.id, source: i.source_name, language: i.lang, published: i.published, title: i.title, excerpt: i.excerpt });

export function triageTask(cfg, items) {
  const limit = Math.min(cfg.site.max_stories * 2, 40), byId = new Map(items.map((i) => [i.id, i])), topics = new Set(cfg.topics.map((t) => t.id));
  return {
    step: 'triage', name: 'triage',
    prompt: fill(cfg.root, 'triage', { limit, reader: cfg.reader ? `\nAbout the reader: ${cfg.reader}\n` : '', topics: cfg.topics.map((t, n) => `${n + 1}. ${JSON.stringify({ id: t.id, name: localName(t.name, 'en'), about: t.about ?? '', include: t.include ?? [], exclude: t.exclude ?? [] })}`).join('\n'), items: JSON.stringify(items.map((i) => ({ id: i.id, source: i.source_name, published: i.published, title: i.title, excerpt: i.excerpt, ...(i.topics ? { only_for_topics: i.topics } : {}) })), null, 1) }),
    validate(a) {
      const bad = [], used = new Set(), out = [];
      if (!Array.isArray(a.stories)) throw new Error('"stories" must be a list');
      a.stories.forEach((s, n) => {
        const at = `stories[${n}]`;
        if (!topics.has(s.topic)) bad.push(`${at}: unknown topic "${s.topic}"`);
        if (!Array.isArray(s.items) || !s.items.length) return bad.push(`${at}: "items" must list at least one id`);
        for (const id of s.items) { if (!byId.has(id)) bad.push(`${at}: unknown item "${id}"`); else if (used.has(id)) bad.push(`${at}: item "${id}" is already in another story`); used.add(id); }
        if (typeof s.score !== 'number' || s.score < 0 || s.score > 100) bad.push(`${at}: "score" must be a number from 0 to 100`);
        out.push({ topic: s.topic, items: s.items, score: s.score, reason: String(s.reason ?? '').slice(0, 300) });
      });
      fail(bad);
      return out;
    },
  };
}

/** The script, not the AI, applies the limits you set. */
export function pick(cfg, stories) {
  const left = Object.fromEntries(cfg.topics.map((t) => [t.id, t.max_stories])), rank = cfg.topics.map((t) => t.id);
  return stories.filter((s) => s.score >= 40).sort((a, b) => b.score - a.score || rank.indexOf(a.topic) - rank.indexOf(b.topic)).filter((s) => left[s.topic]-- > 0).slice(0, cfg.site.max_stories);
}

const FIELDS = ['headline', 'summary', 'highlight', 'why'];
function sameIds(a, stories) {
  if (!Array.isArray(a.stories)) throw new Error('"stories" must be a list');
  const got = new Map(a.stories.map((s) => [s.id, s])), missing = stories.filter((s) => !got.has(s.id));
  if (missing.length) throw new Error('missing story ' + missing.map((s) => `"${s.id}"`).join(', '));
  return stories.map((s) => [s, got.get(s.id)]);
}

export function writeTask(cfg, lang, stories, n, fixes = null) {
  const max = MAX_WORDS[cfg.site.tone];
  return {
    step: 'write', name: `write-${lang}-${fixes ? 'again-' : ''}${n}`,
    prompt: fill(cfg.root, 'write', { language: language(lang), max_words: max, tone: TONE[cfg.site.tone], names: cfg.site.keep_names === false ? `Write foreign names the way ${language(lang)} newspapers do.` : 'Keep names of people, places and organisations in their original spelling.', stories: JSON.stringify(stories.map((s) => ({ id: s.id, sources: s.sources.map(material) })), null, 1), fixes: fixes ? `\nAn earlier version was sent back. Fix these points and keep the rest true to the sources:\n${stories.map((s) => `- ${s.id}: ${fixes[s.id].problems.join(' ')}\n  The earlier version: ${JSON.stringify(Object.fromEntries(FIELDS.map((f) => [f, fixes[s.id].text[f]])))}`).join('\n')}\n` : '' }),
    validate(a) {
      const bad = [];
      const out = sameIds(a, stories).map(([s, w]) => {
        for (const f of FIELDS) if (typeof w[f] !== 'string' || !w[f].trim()) bad.push(`"${s.id}": "${f}" is missing`); else if (/<\/?[a-z][^>]*>|https?:\/\//i.test(w[f])) bad.push(`"${s.id}": "${f}" must hold no HTML and no web address`);
        if (typeof w.headline === 'string' && [...w.headline].length > 120) bad.push(`"${s.id}": the headline is too long`);
        if (typeof w.summary === 'string' && words(w.summary) > max * 1.5) bad.push(`"${s.id}": the summary has ${words(w.summary)} words, and ${max} is the limit`);
        const dis = w.disagree ?? [];
        if (!Array.isArray(dis) || dis.some((d) => !s.sources.some((x) => x.id === d?.item) || typeof d.says !== 'string')) bad.push(`"${s.id}": "disagree" must list {"item","says"} with that story's item ids`);
        return { id: s.id, ...Object.fromEntries(FIELDS.map((f) => [f, String(w[f] ?? '').replace(/\s+/g, ' ').trim()])), disagree: Array.isArray(dis) ? dis : [] };
      });
      fail(bad);
      return out;
    },
  };
}

export function checkTask(cfg, lang, stories, texts, n, again = false) {
  return {
    step: 'check', name: `check-${lang}-${again ? 'again-' : ''}${n}`,
    prompt: fill(cfg.root, 'check', { language: language(lang), stories: JSON.stringify(stories.map((s) => ({ id: s.id, text: Object.fromEntries([...FIELDS, 'disagree'].map((f) => [f, texts.get(s.id)[f]])), sources: s.sources.map(material) })), null, 1) }),
    validate(a) {
      return sameIds(a, stories).map(([s, c]) => {
        if (typeof c.ok !== 'boolean') throw new Error(`"${s.id}": "ok" must be true or false`);
        const problems = (Array.isArray(c.problems) ? c.problems : []).map(String);
        return { id: s.id, problems: c.ok ? [] : problems.length ? problems : ['The checker rejected it without a reason.'] };
      });
    },
  };
}

const EN = { thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100 };
/** "1.5", "1,5" and "300 000" as plain numbers. A last group of three digits is read as thousands. */
const numbers = (s) => [...s.matchAll(/\d+(?:[.,]\d+|[\u00a0\u202f ]\d{3}(?!\d))*/g)].map((m) => {
  const g = m[0].split(/[^\d]/);
  return Number(g.length > 1 && g.at(-1).length !== 3 ? `${g.slice(0, -1).join('')}.${g.at(-1)}` : g.join(''));
});
const significant = (n) => String(n).replace('.', '').replace(/^0+|0+$/g, '');

/** A check that needs no AI: every number above 12 in the text must stand in the sources. */
export function numberProblems(story, w) {
  const src = story.sources.map((s) => `${s.title} ${s.excerpt}`).join(' '), have = [...numbers(src), ...(src.match(/\d+/g) ?? []).map(Number)];
  for (const [k, v] of Object.entries(EN)) if (new RegExp(`\\b${k}`, 'i').test(src)) have.push(v);
  for (const s of story.sources) if (s.published) have.push(Number(s.published.slice(0, 4)));
  // "1.5 million" and "1,500,000" are the same number, so large ones are compared by their digits.
  const known = (n) => have.some((h) => h === n || ((h >= 1000 || n >= 1000) && significant(h) === significant(n)));
  return [...new Set(numbers(FIELDS.map((f) => w[f]).join(' ')))].filter((n) => !(Number.isInteger(n) && n <= 12) && !known(n)).map((n) => `The number ${n} is not in the sources.`);
}
