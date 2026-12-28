import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { issueBody, issueUrl, makeId, steps } from '../site/change.js';
import { loadConfig, readConfigFiles } from '../src/config.mjs';
import { applySteps, handleIssue, readRequest, Refused } from '../src/settings.mjs';
import { buildSite } from '../src/site.mjs';
import { cli, REPO, sh, tmp } from './helpers.mjs';

const fresh = () => { const root = tmp(); fs.cpSync(path.join(REPO, 'config'), path.join(root, 'config'), { recursive: true }); return root; };
const pageData = (root) => JSON.parse(fs.readFileSync(path.join(buildSite(root, { repo: 'someone/airi-news' }).out, 'settings/index.html'), 'utf8').match(/id="data">([\s\S]*?)<\/script>/)[1]);
const event = (body, over = {}) => ({ issue: { number: 7, title: 'Settings change', body, user: { id: 5 }, ...over }, repository: { owner: { id: 5 } } });
const body = (list) => issueBody(list, ['a line'], 'abc123def456');
const read = async () => [{ id: 'x' }];

test('a change made on the page comes out the same in the files, and comments stay', () => {
  const root = fresh(), a = pageData(root), b = structuredClone({ topics: a.topics, sources: a.sources, site: a.site, hidden: a.hidden });
  b.topics[2].max_stories = 5; b.topics[2].name = 'Khoa học & vũ trụ'; b.topics.splice(b.topics.findIndex((t) => t.id === 'society'), 1);
  b.topics.unshift({ id: makeId('Đua xe: F1 "mới"', b.topics.map((x) => x.id)), name: 'Đua xe: F1 "mới"', about: 'F1 # and rallies', include: ['F1', 'yes'], exclude: [], max_stories: 2, active: true });
  b.sources[0].active = false;
  b.sources.push({ id: 'example-org', name: 'Example', feed: 'https://example.org/feed.xml', lang: 'en', terms: 'cleared', active: true });
  b.site = { languages: ['vi', 'en'], tone: 'simple', keep_names: false, ready_by: '07:00', days: ['mon', 'fri'] };
  const list = readRequest(body(steps(a, b))).steps;
  const { files, fresh: added } = applySteps(root, list);
  assert.deepEqual(Object.keys(files), ['topics.yml', 'sources.yml', 'site.yml']); assert.equal(added.length, 1);
  for (const [n, t] of Object.entries(files)) fs.writeFileSync(path.join(root, 'config', n), t);
  loadConfig(root);
  const c = pageData(root);
  for (const k of ['topics', 'sources', 'site', 'hidden']) assert.deepEqual(c[k], b[k]);
  assert.equal(b.topics[0].id, 'dua-xe-f1-moi');
  assert.match(files['site.yml'], /ready_by: "07:00" # 06:00/); assert.match(files['topics.yml'], /What you want to read/);
  assert.equal(readConfigFiles(root).topics.topics.find((x) => x.id === 'science').name.en, 'Science');
});

test('a small change touches only its own lines', () => {
  const root = fresh(), old = fs.readFileSync(path.join(root, 'config/topics.yml'), 'utf8').split('\n');
  const t = applySteps(root, [{ do: 'topic.set', id: 'science', max_stories: 5 }]).files['topics.yml'].split('\n');
  assert.equal(t.length, old.length); assert.equal(t.filter((l, i) => l !== old[i]).length, 1);
});

test('removing a topic also takes care of a source that served only that topic', () => {
  const { files, notes } = applySteps(fresh(), [{ do: 'topic.remove', id: 'ai' }]);
  assert.ok(files['sources.yml']); assert.match(notes[0], /arXiv/);
});

test('what is refused', () => {
  const root = fresh(), no = (list, re) => assert.throws(() => applySteps(root, readRequest(body(list)).steps), (e) => e instanceof Refused && re.test(e.message), String(re));
  no([{ do: 'llm.set', use: 'x' }], /not a known change/);
  no([{ do: 'constructor' }], /not a known change/);
  no([{ do: 'topic.set', id: '../x', max_stories: 1 }], /"id" isn't allowed/);
  no([{ do: 'topic.set', id: 'ai', extra: 1 }], /"extra" isn't allowed/);
  no([{ do: 'topic.set', id: 'ai', about: 'a\nb' }], /"about" isn't allowed/);
  no([{ do: 'topic.set', id: 'gone', active: true }], /any more/);
  no([{ do: 'site.set', languages: [] }], /at least one language/);
  no([{ do: 'site.set', days: [] }], /at least one day/);
  no(readConfigFiles(root).topics.topics.map(({ id }) => ({ do: 'topic.set', id, active: false })), /at least one active topic/);
  const src = { do: 'source.add', id: 'n', name: 'N', lang: 'en', terms: 'cleared', active: true };
  no([{ ...src, feed: 'https://bao.example.vn/rss' }], /Vietnamese/); no([{ ...src, feed: 'http://169.254.169.254/' }], /private address/); no([{ ...src, feed: 'https://globalvoices.org/feed/' }], /already in the list/);
  no([{ do: 'story.hide', id: '2026-01-01-00000000' }], /no story/);
  assert.throws(() => readRequest('hello'), /no change block/); assert.throws(() => readRequest('```json\n{"v":1,\n```'), /damaged/);
});

test('only the owner is heard, by account number', async () => {
  const root = fresh(), good = body([{ do: 'topic.set', id: 'ai', max_stories: 1 }]);
  assert.equal((await handleIssue(root, event(good, { user: { id: 6 } }))).status, 'stranger');
  assert.equal((await handleIssue(root, event(good, { title: 'A question' }))).status, 'ignored');
  assert.match(fs.readFileSync(path.join(root, 'config/topics.yml'), 'utf8'), /max_stories: 3/);
  const r = await handleIssue(root, event(good));
  assert.deepEqual([r.status, r.files, r.request], ['ready', ['topics.yml'], 'abc123def456']);
  assert.equal((await handleIssue(root, event(good))).status, 'refused');
});

test('a new source whose feed does not work stops the change', async () => {
  const root = fresh(), b = body([{ do: 'source.add', id: 'n', name: 'New', feed: 'https://example.org/x', lang: 'en', terms: 'cleared', active: true }]);
  const r = await handleIssue(root, event(b), { read: async () => { throw new Error('the site answered 404'); } });
  assert.equal(r.status, 'refused'); assert.match(r.problems[0], /answered 404/);
  assert.equal((await handleIssue(root, event(b), { read })).status, 'ready');
});

test('a long change does not go in the address', () => {
  assert.ok(issueUrl('a/b', body([{ do: 'topic.remove', id: 'ai' }]))); assert.equal(issueUrl('a/b', 'ữ'.repeat(2000)), null);
});

test('from issue to pull request, with a real git remote and a stand-in for gh', async () => {
  const root = fresh(), bin = tmp(), log = path.join(bin, 'log'), bare = path.join(tmp(), 'r.git');
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\necho "$@" >> ${log}\ncase "$1 $2" in "pr list") echo "[]";; "pr create") echo https://github.com/x/y/pull/9;; esac\nfor a; do case "$a" in */body.md) cat "$a" >> ${log};; esac; done\n`, { mode: 0o755 });
  sh(root, 'git', 'init', '-q', '-b', 'main'); sh(root, 'git', 'init', '-q', '--bare', bare);
  for (const [k, v] of [['user.name', 't'], ['user.email', 't@example.com'], ['commit.gpgsign', 'false']]) sh(root, 'git', 'config', k, v);
  fs.writeFileSync(path.join(root, '.gitignore'), '.work\n'); sh(root, 'git', 'add', '.'); sh(root, 'git', 'commit', '-qm', 'x'); sh(root, 'git', 'remote', 'add', 'origin', bare); sh(root, 'git', 'push', '-q', 'origin', 'main');
  const ev = path.join(bin, 'event.json'), env = { PATH: `${bin}:${process.env.PATH}`, GITHUB_EVENT_PATH: ev };
  fs.writeFileSync(ev, JSON.stringify(event(body([{ do: 'topic.set', id: 'ai', name: '$(touch /tmp/owned) `id` @someone' }]))));
  let r = await cli(root, ['change'], env); assert.equal(r.code, 0, r.out);
  r = await cli(root, ['answer'], env); assert.equal(r.code, 0, r.out); assert.match(r.out, /pull\/9/);
  assert.equal(sh(bare, 'git', 'diff', '--name-only', 'main', 'settings/issue-7'), 'config/topics.yml');
  const said = fs.readFileSync(log, 'utf8');
  assert.match(said, /Closes #7/); assert.match(said, /<!-- request abc123def456 -->/); assert.ok(!said.includes('touch'));
  fs.writeFileSync(log, ''); sh(root, 'git', 'checkout', '-q', 'main');
  fs.writeFileSync(ev, JSON.stringify(event('nothing here')));
  await cli(root, ['change'], env); r = await cli(root, ['answer'], env); assert.equal(r.code, 0, r.out);
  assert.match(fs.readFileSync(log, 'utf8'), /issue comment 7[\s\S]*no change block[\s\S]*issue close 7/);
});
