import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseDocument, isMap } from 'yaml';
import { TITLE } from '../site/change.js';
import { readFeed } from './collect.mjs';
import { checkConfig, feedProblem, LANGUAGES, loadConfig, localNow, readConfigFiles, STORY_ID } from './config.mjs';

const FILES = ['topics.yml', 'sources.yml', 'site.yml', 'hidden.yml'];
const ID = /^[a-z0-9-]{1,40}$/;
const yes = (v) => typeof v === 'boolean';
const line = (max, min = 0) => (v) => typeof v === 'string' && v.trim().length >= min && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);
const list = (ok, max) => (v) => Array.isArray(v) && v.length <= max && v.every(ok) && new Set(v).size === v.length;
const id = (v) => typeof v === 'string' && ID.test(v);
const story = (v) => typeof v === 'string' && STORY_ID.test(v);
const one = (...o) => (v) => o.includes(v);
const topic = { name: line(80, 1), about: line(400), include: list(line(60, 1), 30), exclude: list(line(60, 1), 30), max_stories: (v) => Number.isInteger(v) && v >= 1 && v <= 10, active: yes };

/** Every step the settings page can ask for, and what each part may hold. Anything else is refused. */
const SHAPES = {
  'topic.add': { need: { id, name: topic.name, max_stories: topic.max_stories, active: yes }, may: topic },
  'topic.set': { need: { id }, may: topic },
  'topic.remove': { need: { id } },
  'topic.order': { need: { ids: list(id, 60) } },
  'source.add': { need: { id, name: line(80, 1), feed: line(500, 1), lang: one(...Object.keys(LANGUAGES)), terms: one('cleared', 'unchecked'), active: yes } },
  'source.set': { need: { id }, may: { active: yes, terms: one('cleared') } },
  'site.set': { need: {}, may: { languages: list(one(...Object.keys(LANGUAGES)), 8), tone: one('neutral', 'simple', 'brief'), keep_names: yes, ready_by: one('06:00', '07:00', '08:00'), days: list(one('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'), 7) } },
  'story.hide': { need: { id: story } },
  'story.show': { need: { id: story } },
};

export class Refused extends Error {
  constructor(problems) { super(problems.join('\n')); this.problems = problems; }
}

/** Reads the change out of the issue text. The text is data: nothing in it is ever run. */
export function readRequest(body) {
  const text = String(body ?? '');
  if (text.length > 60_000) throw new Refused(['The issue is too long.']);
  const m = [...text.matchAll(/```json\s*\n([\s\S]*?)\n\s*```/g)].at(-1);
  if (!m) throw new Refused(['The issue holds no change block. Use the settings page to make one.']);
  let r;
  try { r = JSON.parse(m[1]); } catch { throw new Refused(['The change block was damaged. Send the change again from the settings page.']); }
  if (r?.v !== 1 || !Array.isArray(r.steps) || !r.steps.length || r.steps.length > 100) throw new Refused(['The change block has an unknown form. Reload the settings page and try again.']);
  const bad = [];
  r.steps.forEach((s, n) => {
    const shape = Object.hasOwn(SHAPES, s?.do) ? SHAPES[s.do] : null;
    if (!shape) { bad.push(`Step ${n + 1} is not a known change.`); return; }
    const may = { ...shape.need, ...shape.may };
    for (const k of Object.keys(shape.need)) if (!Object.hasOwn(s, k)) bad.push(`Step ${n + 1} (${s.do}) has no ${k}.`);
    for (const [k, v] of Object.entries(s)) if (k !== 'do' && !(Object.hasOwn(may, k) && may[k](v))) bad.push(`Step ${n + 1} (${s.do}): the value of "${k.replace(/[^\w.-]/g, '').slice(0, 30)}" isn't allowed.`);
  });
  if (bad.length) throw new Refused(bad.slice(0, 10));
  return { steps: r.steps, request: /^[a-z0-9]{6,20}$/.test(r.request ?? '') ? r.request : '' };
}

/** Applies the steps to the YAML files and keeps their comments. Returns the new text of each changed file. */
export function applySteps(root, list) {
  const file = (n) => path.join(root, 'config', n), docs = {}, notes = [], fresh = [], bad = [];
  for (const n of FILES) docs[n] = parseDocument(fs.existsSync(file(n)) ? fs.readFileSync(file(n), 'utf8') : 'stories: []\n');
  const site = docs['site.yml'], main = site.toJS().languages[0], today = localNow(site.toJS().timezone).date;
  const rows = (n, key) => docs[n].get(key).items, find = (n, key, i) => rows(n, key).find((x) => x.get('id') === i);
  const put = (map, doc, k, v) => map.set(k, Array.isArray(v) ? doc.createNode(v, { flow: true }) : v);
  const topics = docs['topics.yml'], sources = docs['sources.yml'];
  const setTopic = (t, s) => {
    for (const k of ['about', 'include', 'exclude', 'max_stories', 'active']) if (Object.hasOwn(s, k)) put(t, topics, k, s[k]);
    if (Object.hasOwn(s, 'name')) { if (isMap(t.get('name'))) t.get('name').set(main, s.name); else t.set('name', topics.createNode({ [main]: s.name }, { flow: true })); }
  };
  for (const s of list) {
    const known = (n, key, what) => { const x = find(n, key, s.id); if (!x) bad.push(`There is no ${what} "${s.id}" any more. Reload the settings page and try again.`); return x; };
    if (s.do === 'topic.add') {
      if (find('topics.yml', 'topics', s.id)) { bad.push(`A topic "${s.id}" already exists.`); continue; }
      const t = topics.createNode({ id: s.id }); setTopic(t, { name: s.name, about: s.about ?? '', include: s.include ?? [], exclude: s.exclude ?? [], max_stories: s.max_stories, active: s.active });
      t.spaceBefore = true; rows('topics.yml', 'topics').push(t);
    } else if (s.do === 'topic.set') { const t = known('topics.yml', 'topics', 'topic'); if (t) setTopic(t, s); }
    else if (s.do === 'topic.remove') {
      const t = known('topics.yml', 'topics', 'topic'); if (!t) continue;
      const all = rows('topics.yml', 'topics'); all.splice(all.indexOf(t), 1);
      for (const x of rows('sources.yml', 'sources')) {
        const only = x.toJSON().topics; if (!only?.includes(s.id)) continue;
        const left = only.filter((k) => k !== s.id);
        if (left.length) put(x, sources, 'topics', left);
        else { x.delete('topics'); x.set('active', false); notes.push(`The source ${x.get('name')} (${x.get('id')}) served only the removed topic, so it is turned off.`); }
      }
    } else if (s.do === 'topic.order') {
      const all = rows('topics.yml', 'topics'), at = (t) => { const i = s.ids.indexOf(t.get('id')); return i < 0 ? s.ids.length : i; };
      const sorted = all.map((t, i) => [at(t), i, t]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
      sorted.forEach((t, i) => { t.spaceBefore = i > 0; }); all.splice(0, all.length, ...sorted);
    } else if (s.do === 'source.add') {
      if (find('sources.yml', 'sources', s.id) || rows('sources.yml', 'sources').some((x) => x.get('feed') === s.feed)) { bad.push(`The source "${s.name}" is already in the list.`); continue; }
      const p = feedProblem(s.feed); if (p) { bad.push(`The address of "${s.name}" ${p}.`); continue; }
      const x = sources.createNode({ id: s.id, name: s.name, feed: s.feed, lang: s.lang, terms: s.terms, ...(s.terms === 'cleared' ? { terms_read: today } : {}), active: s.terms === 'cleared' && s.active });
      x.spaceBefore = true; rows('sources.yml', 'sources').push(x); fresh.push(x.toJSON());
    } else if (s.do === 'source.set') {
      const x = known('sources.yml', 'sources', 'source'); if (!x) continue;
      if (s.terms) { x.set('terms', s.terms); x.set('terms_read', today); }
      if (Object.hasOwn(s, 'active')) { if (s.active && x.get('terms') !== 'cleared') bad.push(`Read the terms of "${x.get('name')}" before turning it on.`); else x.set('active', s.active); }
    } else if (s.do === 'site.set') { for (const [k, v] of Object.entries(s)) if (k !== 'do') put(site, site, k, v); }
    else {
      const h = docs['hidden.yml'], now = h.toJS()?.stories ?? [], next = s.do === 'story.hide' ? [...new Set([...now, s.id])] : now.filter((x) => x !== s.id);
      if (s.do === 'story.hide' && !fs.existsSync(path.join(root, 'news', ...s.id.slice(0, 10).split('-')))) { bad.push(`There is no story "${s.id}".`); continue; }
      h.set('stories', h.createNode(next, { flow: !next.length }));
    }
  }
  if (bad.length) throw new Refused(bad);
  bad.push(...checkConfig({ ...readConfigFiles(root), topics: docs['topics.yml'].toJS(), sources: docs['sources.yml'].toJS(), site: docs['site.yml'].toJS(), hidden: docs['hidden.yml'].toJS() }));
  if (bad.length) throw new Refused(bad);
  const files = {};
  for (const n of FILES) { const t = docs[n].toString({ lineWidth: 0, flowCollectionPadding: true }); if (!fs.existsSync(file(n)) || t !== fs.readFileSync(file(n), 'utf8')) files[n] = t; }
  return { files, notes, fresh };
}

/** The first half: who sent it, what it asks, and whether it holds up. Writes the files and returns what happened. */
export async function handleIssue(root, event, { read = readFeed } = {}) {
  const issue = event.issue, number = issue?.number;
  if (!Number.isInteger(number) || !String(issue.title).startsWith(TITLE)) return { status: 'ignored' };
  // By account number, because a name can be given up and taken by someone else.
  if (!event.repository?.owner?.id || issue.user?.id !== event.repository.owner.id) return { status: 'stranger', number };
  try {
    const { steps, request } = readRequest(issue.body), { files, notes, fresh } = applySteps(root, steps);
    for (const s of fresh) {
      try { const items = await read(s); notes.push(`${s.name}: the feed works and holds ${items.length} stories now.`); if (!items.length) throw new Error('it holds no stories'); }
      catch (e) { throw new Refused([`The feed of "${s.name}" can't be used: ${e.message}. Check the address, or leave this source out.`]); }
    }
    if (!Object.keys(files).length) return { status: 'refused', number, problems: ['These settings are already in the repository, so there is nothing to change.'] };
    for (const [n, t] of Object.entries(files)) fs.writeFileSync(path.join(root, 'config', n), t);
    loadConfig(root);
    return { status: 'ready', number, request, files: Object.keys(files), notes };
  } catch (e) {
    if (e instanceof Refused) return { status: 'refused', number, problems: e.problems };
    throw e;
  }
}

const md = (s) => String(s).replace(/[\r\n]+/g, ' ').replace(/([\\`*_{}[\]()#+!|<>~])/g, '\\$1').replace(/@/g, '@\u200b');

/** The second half: the pull request, or the answer on the issue. */
export function answerIssue(root, r, { base = loadConfig(root).site.pull_request?.base ?? 'main' } = {}) {
  if (r.status === 'ignored') return { url: null };
  const run = (cmd, ...a) => { try { return execFileSync(cmd, a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch (e) { throw new Error(`${cmd} ${a.slice(0, 2).join(' ')} failed: ${(e.stderr || e.message).trim()}`); } };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-')), body = path.join(tmp, 'body.md'), n = String(r.number);
  try {
    if (r.status !== 'ready') {
      fs.writeFileSync(body, r.status === 'stranger' ? 'Only the owner of this repository can change its settings, so this issue is closed.\n' : `No pull request was opened, because:\n\n${r.problems.map((p) => `- ${md(p)}`).join('\n')}\n\nFix it on the settings page and send it again.\n`);
      run('gh', 'issue', 'comment', n, '--body-file', body);
      run('gh', 'issue', 'close', n, '--reason', 'not planned');
      return { url: null };
    }
    const branch = `settings/issue-${n}`, title = `Settings: change ${r.files.map((f) => f.replace('.yml', '')).join(', ')}`;
    run('git', 'checkout', '-B', branch);
    run('git', 'add', '--', ...r.files.map((f) => `config/${f}`));
    run('git', 'commit', '-m', title);
    run('git', 'push', '--force', 'origin', `HEAD:refs/heads/${branch}`);
    fs.writeFileSync(body, `Changes ${r.files.map((f) => `\`config/${f}\``).join(', ')}, as asked in #${n}. The new settings passed the check.\n\n${r.notes.map((x) => `- ${md(x)}`).join('\n')}${r.notes.length ? '\n\n' : ''}Hidden stories leave the site a few minutes after you merge. Other changes apply from the next morning's news.\n\nCloses #${n}\n${r.request ? `\n<!-- request ${r.request} -->\n` : ''}`);
    const open = JSON.parse(run('gh', 'pr', 'list', '--head', branch, '--base', base, '--state', 'open', '--json', 'url') || '[]')[0]?.url;
    if (open) return { url: open };
    return { url: run('gh', 'pr', 'create', '--base', base, '--head', branch, '--title', title, '--body-file', body).split('\n').at(-1) };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
