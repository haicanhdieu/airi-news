import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { readPage, WHOLE } from './collect.mjs';
import { editionDir, localName } from './config.mjs';
import { askModel, parseJson, profileFor, Unusable } from './llm.mjs';
import { checkTask, numberProblems, pick, triageTask, writeTask } from './tasks.mjs';

const GROUP = 3; // stories in one question to the AI, now that each comes with its whole article
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const writeJson = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(d, null, 2) + '\n'); };
const groups = (l) => Array.from({ length: Math.ceil(l.length / GROUP) }, (_, i) => l.slice(i * GROUP, i * GROUP + GROUP));

/** Thrown when a local agent still has to answer some tasks. */
export class NeedAnswers extends Error { constructor(tasks) { super('answers needed'); this.tasks = tasks; } }

export const workDir = (cfg, date) => path.join(cfg.root, '.work', date);

/**
 * Every AI step goes through here, whoever does the thinking. A usable answer is kept in
 * .work/<date>/answers, so a run that stopped goes on from there and never asks twice.
 */
export function createAsker(cfg, date, { agent = false, profile, log = () => {} } = {}) {
  const dir = workDir(cfg, date), usageFile = path.join(dir, 'usage.json');
  const usage = fs.existsSync(usageFile) ? readJson(usageFile) : { calls: 0, tokens_in: 0, tokens_out: 0, by: [] };
  const save = () => writeJson(usageFile, usage);
  const count = {
    next() { if (usage.calls >= (cfg.llm.max_calls ?? 40)) throw new Error(`Stopped at the limit of ${usage.calls} AI calls a day (max_calls in config/llm.yml).`); usage.calls++; save(); },
    tokens(r) { usage.tokens_in += r.in; usage.tokens_out += r.out; save(); },
  };
  /** With `partly`, a task that got no usable answer gives back that error instead of stopping the run. */
  return async function ask(tasks, { partly = false } = {}) {
    const done = new Map(), open = [];
    for (const t of tasks) {
      const file = `${t.name}-${crypto.createHash('sha256').update(t.prompt).digest('hex').slice(0, 8)}`;
      t.answer = path.join(dir, 'answers', file + '.json'); t.file = path.join(dir, 'tasks', file + '.md');
      if (fs.existsSync(t.answer)) { try { done.set(t, t.validate(parseJson(fs.readFileSync(t.answer, 'utf8')))); continue; } catch (e) { t.problem = e.message; } }
      open.push(t);
    }
    if (open.length && agent) {
      for (const t of open) { fs.mkdirSync(path.dirname(t.file), { recursive: true }); fs.mkdirSync(path.dirname(t.answer), { recursive: true }); fs.writeFileSync(t.file, t.prompt + '\n'); }
      throw new NeedAnswers(open);
    }
    const queue = [...open];
    await Promise.all(Array.from({ length: 2 }, async () => {
      for (let t; (t = queue.shift());) {
        const p = profileFor(cfg, t.step, profile);
        log(`  asking ${p.name}${p.model ? ` (${p.model})` : ''}: ${t.name}`);
        let raw;
        let value;
        try { value = await askModel(p, t.prompt, (a) => { const v = t.validate(a); raw = a; return v; }, { count }); }
        catch (e) { if (!partly || !(e instanceof Unusable)) throw e; log(`  ${t.name}: ${e.message}`); done.set(t, e); continue; }
        writeJson(t.answer, raw); done.set(t, value);
        const by = p.model ? `${p.name}/${p.model}` : p.name; if (!usage.by.includes(by)) { usage.by.push(by); save(); }
      }
    }));
    if (agent && !usage.by.includes('local agent')) { usage.by.push('local agent'); save(); }
    return tasks.map((t) => done.get(t));
  };
}

export async function triage(cfg, date, ask) {
  const f = path.join(workDir(cfg, date), 'items.json');
  if (!fs.existsSync(f)) throw new Error('Nothing has been collected for this day yet. Run "collect" first.');
  const { items } = readJson(f);
  if (!items.length) throw new Error('The sources had no new stories in this period.');
  const byId = new Map(items.map((i) => [i.id, i]));
  const [chosen] = await ask([triageTask(cfg, items)]);
  const stories = pick(cfg, chosen, (s) => s.items.map((i) => byId.get(i).source)).map((s) => ({ id: `${date}-${s.items[0]}`, topic: s.topic, score: s.score, reason: s.reason, sources: s.items.map((i) => byId.get(i)) }));
  writeJson(path.join(workDir(cfg, date), 'picks.json'), { date, considered: items.length, stories });
  return stories;
}

/** Reads the full article behind each chosen story, where the source allows it. The text stays in .work and is read once a day. */
export async function readArticles(cfg, date, stories, log = () => {}) {
  const f = path.join(workDir(cfg, date), 'articles.json'), have = fs.existsSync(f) ? readJson(f) : {}; // each article once
  const queue = stories.flatMap((s) => s.sources).filter((i) => cfg.sources.find((x) => x.id === i.source)?.text === 'page' && !have[i.id]);
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let i; (i = queue.shift());) {
      try { have[i.id] = { text: await readPage(i, cfg.sources.find((x) => x.id === i.source)) }; if (have[i.id].text.length < WHOLE) throw new Error(`its page held only ${have[i.id].text.length} characters of text`); }
      catch (e) { have[i.id] = { text: '', why: e.message }; log(`   Only the summary of "${i.title}" can be used: ${e.message}`); }
    }
  }));
  writeJson(f, have);
  return stories.map((s) => ({ ...s, sources: s.sources.map((i) => (have[i.id]?.text ? { ...i, text: have[i.id].text, whole: true } : i)) }));
}

async function writeOne(cfg, lang, stories, ask) {
  const texts = new Map(), dropped = [];
  const drop = (s, why) => { dropped.push({ id: s.id, title: s.sources[0].title, why }); texts.delete(s.id); };
  // One question holds a few stories. When its answer can't be used, each story is asked alone, so one bad answer costs one story at most.
  const each = async (list, make) => {
    const g = groups(list), first = await ask(g.map((x, n) => make(x, String(n + 1))), { partly: true });
    const rows = first.filter(Array.isArray).flat(), alone = g.flatMap((x, n) => (Array.isArray(first[n]) ? [] : x.map((s, i) => [s, `${n + 1}-${i + 1}`])));
    const second = alone.length ? await ask(alone.map(([s, name]) => make([s], name)), { partly: true }) : [];
    second.forEach((r, i) => (Array.isArray(r) ? rows.push(...r) : drop(alone[i][0], [r.message])));
    return rows;
  };
  const review = async (list, again) => {
    const found = new Map(list.map((s) => [s.id, numberProblems(s, texts.get(s.id))]));
    for (const row of await each(list, (g, n) => checkTask(cfg, lang, g, texts, n, again))) found.get(row.id).push(...row.problems);
    return found;
  };
  const left = (list) => list.filter((s) => texts.has(s.id));
  for (const t of await each(stories, (g, n) => writeTask(cfg, lang, g, n))) texts.set(t.id, t);
  const first = await review(left(stories), false), again = left(stories).filter((s) => first.get(s.id).length);
  if (again.length) {
    for (const t of await each(again, (g, n) => writeTask(cfg, lang, g, n, Object.fromEntries(g.map((s) => [s.id, { problems: first.get(s.id), text: texts.get(s.id) }]))))) texts.set(t.id, t);
    const second = await review(left(again), true);
    for (const s of left(again)) if (second.get(s.id).length) drop(s, second.get(s.id));
  }
  return { texts, rewritten: again.length, dropped };
}

const mark = (s, w) => (w.disagree.length > 1 ? 'disagree' : new Set(s.sources.map((x) => x.source_name)).size > 1 ? 'several' : 'one');

export async function write(cfg, date, picked, ask, { now = new Date(), log } = {}) {
  const stories = await readArticles(cfg, date, picked, log);
  const dir = path.join(cfg.root, editionDir(date)), report = { date, languages: {} };
  const out = [], licence = (i) => cfg.sources.find((x) => x.id === i.source)?.licence;
  for (const lang of cfg.site.languages) {
    const { texts, rewritten, dropped } = await writeOne(cfg, lang, stories, ask);
    const kept = stories.filter((s) => texts.has(s.id));
    report.languages[lang] = { stories: kept.length, rewritten, dropped };
    if (kept.length < cfg.site.min_stories) throw new Error(`Only ${kept.length} stories passed the check in "${lang}", and min_stories is ${cfg.site.min_stories}. No edition was made.` + dropped.map((d) => `\n- ${d.title}: ${d.why.join(' ')}`).join(''));
    out.push([lang, {
      date, lang, made_at: now.toISOString(),
      topics: Object.fromEntries(cfg.topics.filter((t) => kept.some((s) => s.topic === t.id)).map((t) => [t.id, localName(t.name, lang)])),
      stories: kept.map((s) => { const w = texts.get(s.id); return { id: s.id, topic: s.topic, mark: mark(s, w), headline: w.headline, summary: w.summary, highlight: w.highlight, why: w.why, body: w.body, ...(w.disagree.length > 1 ? { disagree: w.disagree.map((d) => ({ source: s.sources.find((x) => x.id === d.item).source_name, says: d.says })) } : {}), sources: s.sources.map((x) => ({ name: x.source_name, lang: x.lang, time: x.published, title: x.title, url: x.url, whole: Boolean(x.whole), ...(x.author ? { author: x.author } : {}), ...(licence(x) ? { licence: licence(x) } : {}) })) }; }),
    }]);
  }
  // All languages are ready, so the files are written together or not at all.
  const c = readJson(path.join(workDir(cfg, date), 'items.json')), u = path.join(workDir(cfg, date), 'usage.json');
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [lang, e] of out) writeJson(path.join(dir, lang + '.json'), e);
  const run = { ...report, made_at: now.toISOString(), sources_read: c.sources_ok, sources_failed: c.sources_failed, considered: c.items.length, chosen: stories.length, ai: fs.existsSync(u) ? readJson(u) : { calls: 0, by: [] } };
  writeJson(path.join(dir, 'run.json'), run);
  return { dir, run };
}
