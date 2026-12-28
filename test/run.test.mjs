import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { after } from 'node:test';
import { cli, fakeAi, ITEMS, project, rss, serve as listen, sh, tmp } from './helpers.mjs';

const DATE = '2026-12-27';
const open = []; after(() => Promise.all(open.map((s) => s.close())));
const serve = async (h) => { const s = await listen(h); open.push(s); return s; };
const body = async (req) => { let s = ''; for await (const c of req) s += c; return s; };
const feeds = () => serve((q, r) => (ITEMS[q.url.slice(1)] ? r.end(rss(ITEMS[q.url.slice(1)])) : r.writeHead(500).end()));
const read = (root, f) => JSON.parse(fs.readFileSync(path.join(root, 'news/2026/12/27', f), 'utf8'));

function checkEdition(root) {
  const e = read(root, 'vi.json');
  assert.deepEqual(e.stories.map((s) => s.topic), ['climate', 'science', 'ai']);
  assert.equal(e.stories[0].mark, 'several'); assert.equal(e.stories[1].mark, 'one');
  assert.deepEqual(e.stories[0].sources.map((s) => s.url), ['https://a.example/port', 'https://b.example/cranes']);
  assert.ok(!JSON.stringify(e).includes('999'), 'the wrong number was corrected');
  assert.ok(!JSON.stringify(e).includes('Teachers can see'), "the sources' excerpts are not saved");
  assert.equal(read(root, 'run.json').languages.vi.rewritten, 1);
}

test('works with a service that speaks the OpenAI format, through a busy moment and a bad answer', async () => {
  const f = await feeds(); let n = 0; const seen = [];
  const ai = await serve(async (q, r) => {
    const b = JSON.parse(await body(q)); n++; seen.push([q.url, q.headers.authorization, b.model]);
    if (n === 1) return r.writeHead(429, { 'retry-after': '0' }).end();
    if (n === 2) return r.writeHead(400).end();
    const text = n === 3 ? 'Sorry, here you go' : JSON.stringify(fakeAi(b.messages[1].content));
    r.end(JSON.stringify({ choices: [{ message: { content: text } }], usage: { prompt_tokens: 100, completion_tokens: 10 } }));
  });
  const root = project({ a: f.url + '/a', b: f.url + '/b' }, { llm: { type: 'openai', base_url: ai.url + '/v1/', model: 'm', api_key_env: 'K' } });
  const miss = await cli(root, ['run', '--date', DATE]);
  assert.equal(miss.code, 1); assert.match(miss.out, /environment variable K/);
  const { code, out } = await cli(root, ['run', '--date', DATE], { K: 'secret-key' });
  assert.equal(code, 0, out); assert.match(out, /EDITION READY/); checkEdition(root);
  assert.deepEqual(seen[0], ['/v1/chat/completions', 'Bearer secret-key', 'm']);
  assert.ok(!sh(root, 'grep', '-rl', 'EDITION\\|"date"', '.').includes('secret-key'));
  assert.throws(() => sh(root, 'grep', '-r', 'secret-key', '.'), 'the key is written nowhere');
  const before = n; const again = await cli(root, ['run', '--date', DATE], { K: 'secret-key' });
  assert.equal(again.code, 0); assert.equal(n, before, 'a second run asks nothing again');
});

test('works with the Claude API', async () => {
  const f = await feeds(); let head;
  const ai = await serve(async (q, r) => {
    const b = JSON.parse(await body(q)); head = [q.url, q.headers['x-api-key'] ?? q.headers.authorization, b.model, b.temperature];
    const text = JSON.stringify(fakeAi(b.messages[0].content)); const ev = (t, d) => r.write(`event: ${t}\ndata: ${JSON.stringify({ type: t, ...d })}\n\n`);
    r.writeHead(200, { 'content-type': 'text/event-stream' });
    ev('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: b.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1 } } });
    ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }); ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text } }); ev('content_block_stop', { index: 0 });
    ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 10 } }); ev('message_stop', {}); r.end();
  });
  const root = project({ a: f.url + '/a', b: f.url + '/b' }, { llm: { type: 'anthropic', base_url: ai.url, model: 'claude-haiku-5-5', api_key_env: 'K' } });
  const { code, out } = await cli(root, ['run', '--date', DATE], { K: 'secret-key' });
  assert.equal(code, 0, out); checkEdition(root); assert.deepEqual(head, ['/v1/messages', 'Bearer secret-key', 'claude-haiku-5-5', undefined]);
});

test('works with a command-line AI, in an empty folder', async () => {
  const f = await feeds(), bin = tmp(), tool = path.join(bin, 'ai.mjs');
  fs.writeFileSync(tool, `import fs from 'node:fs'; import { fakeAi } from ${JSON.stringify(new URL('./helpers.mjs', import.meta.url).href)};
    if (fs.readdirSync('.').length) process.exit(9); const p = fs.readFileSync(0, 'utf8'); console.log('Here it is:', JSON.stringify(fakeAi(p.slice(p.indexOf('\\n\\n') + 2))));`);
  const root = project({ a: f.url + '/a', b: f.url + '/b' }, { llm: { type: 'command', command: [process.execPath, tool] } });
  const { code, out } = await cli(root, ['run', '--date', DATE]);
  assert.equal(code, 0, out); checkEdition(root);
});

test('a local agent does the same steps by answering files', async () => {
  const f = await feeds(), root = project({ a: f.url + '/a', b: f.url + '/b' }), rounds = [];
  for (let i = 0; i < 12; i++) {
    const { code, out } = await cli(root, ['run', '--agent', '--date', DATE]); assert.equal(code, 0, out);
    if (out.includes('EDITION READY')) break;
    const pairs = [...out.matchAll(/read: {2}(\S+)\n {2}write: (\S+)/g)]; rounds.push(pairs.map((p) => path.basename(p[1]).replace(/-[0-9a-f]{8}\.md$/, '')).join());
    for (const [, t, a] of pairs) fs.writeFileSync(path.join(root, a), i === 0 ? '{"stories":[{"topic":"nope","items":["zz"],"score":5}]}' : JSON.stringify(fakeAi(fs.readFileSync(path.join(root, t), 'utf8'))));
    if (i === 1) assert.match(out, /not usable: stories\[0\]: unknown topic "nope"/);
  }
  assert.deepEqual(rounds, ['triage', 'triage', 'write-vi-1', 'check-vi-1', 'write-vi-again-1', 'check-vi-again-1']);
  checkEdition(root); assert.deepEqual(read(root, 'run.json').ai.by, ['local agent']);
});

test('stops rather than publish a thin or half-read day', async () => {
  const f = await feeds();
  const down = project({ a: f.url + '/a', x: f.url + '/x', y: f.url + '/y' }); const r = await cli(down, ['collect', '--date', DATE]);
  assert.equal(r.code, 1); assert.match(r.out, /Only 1 of 3 sources answered/);
  const tool = path.join(tmp(), 'ai.mjs');
  fs.writeFileSync(tool, `import fs from 'node:fs'; import { fakeAi } from ${JSON.stringify(new URL('./helpers.mjs', import.meta.url).href)}; const p = fs.readFileSync(0, 'utf8'); const a = fakeAi(p.slice(p.indexOf('\\n\\n') + 2)); if (a.stories[0].ok) a.stories[0] = { ...a.stories[0], ok: false, problems: ['wrong'] }; console.log(JSON.stringify(a));`);
  const thin = project({ a: f.url + '/a', b: f.url + '/b' }, { llm: { type: 'command', command: [process.execPath, tool] } }); const t = await cli(thin, ['run', '--date', DATE]);
  assert.equal(t.code, 1); assert.match(t.out, /Only 2 stories passed/); assert.ok(!fs.existsSync(path.join(thin, 'news')));
  const cap = project({ a: f.url + '/a', b: f.url + '/b' }, { llm: { type: 'command', command: [process.execPath, '-e', 'console.log("no")'] } }); const c = await cli(cap, ['run', '--date', DATE]);
  assert.equal(c.code, 1); assert.match(c.out, /no usable answer after 3 tries/);
});

test('opens one pull request a day and leaves open work alone', async () => {
  const f = await feeds(), bin = tmp(), log = path.join(bin, 'log');
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\necho "$@" >> "${log}"\ncase "$1 $2" in "pr list") [ -f "${bin}/open" ] && echo '[{"url":"https://github.com/o/r/pull/7"}]' || echo '[]';; "pr create") touch "${bin}/open"; for a; do [ "$p" = --body-file ] && cp "$a" "${bin}/body.md"; p="$a"; done; echo https://github.com/o/r/pull/7;; esac\n`, { mode: 0o755 });
  const tool = path.join(bin, 'ai.mjs'); fs.writeFileSync(tool, `import fs from 'node:fs'; import { fakeAi } from ${JSON.stringify(new URL('./helpers.mjs', import.meta.url).href)}; const p = fs.readFileSync(0, 'utf8'); console.log(JSON.stringify(fakeAi(p.slice(p.indexOf('\\n\\n') + 2))));`);
  const root = project({ a: f.url + '/a', b: f.url + '/b' }, { llm: { type: 'command', command: [process.execPath, tool] } }), remote = tmp(), env = { PATH: `${bin}:${process.env.PATH}` };
  sh(remote, 'git', 'init', '-q', '--bare', '-b', 'main'); sh(root, 'git', 'init', '-q', '-b', 'main');
  for (const [k, v] of [['user.name', 't'], ['user.email', 't@example.com'], ['commit.gpgsign', 'false']]) sh(root, 'git', 'config', k, v);
  fs.writeFileSync(path.join(root, '.gitignore'), '.work/\n'); sh(root, 'git', 'add', '.'); sh(root, 'git', 'commit', '-qm', 'start'); sh(root, 'git', 'remote', 'add', 'origin', remote); sh(root, 'git', 'push', '-q', 'origin', 'main');
  fs.writeFileSync(path.join(root, 'draft.txt'), 'my unfinished work'); sh(root, 'git', 'checkout', '-qb', 'mine');
  const { code, out } = await cli(root, ['all', '--date', DATE], env);
  assert.equal(code, 0, out); assert.match(out, /pull\/7/);
  assert.equal(sh(root, 'git', 'branch', '--show-current'), 'mine'); assert.equal(fs.readFileSync(path.join(root, 'draft.txt'), 'utf8'), 'my unfinished work');
  assert.deepEqual(sh(remote, 'git', 'diff', '--name-only', 'main', `news/${DATE}`).split('\n'), ['news/2026/12/27/run.json', 'news/2026/12/27/vi.json']);
  const pr = fs.readFileSync(path.join(bin, 'body.md'), 'utf8'); assert.match(pr, /From Source A \(summary only\): \[Velmar port begins six-month hydrogen crane trial\]\(<https:\/\/a\.example\/port>\)/); assert.match(pr, /1 rewritten after the check/);
  const second = await cli(root, ['pr', '--date', DATE], env); assert.equal(second.code, 0, second.out);
  const calls = fs.readFileSync(log, 'utf8'); assert.equal(calls.match(/pr create/g).length, 1); assert.match(calls, /pr edit/); assert.ok(!/pr merge/.test(calls), 'it never merges unless told to');
  assert.equal(sh(root, 'git', 'worktree', 'list').split('\n').length, 1);
  sh(remote, 'git', 'update-ref', 'refs/heads/main', `refs/heads/news/${DATE}`); const third = await cli(root, ['pr', '--date', DATE], env); assert.match(third.out, /already on the main branch/);
});

test('a run reads the full articles, keeps their text out of the news files, and copes with a page that fails', async () => {
  const long = (w) => [1, 2, 3, 4].map((n) => `<p>Part ${n}. ${`The ${w} port ran 14 cranes on hydrogen. `.repeat(12)}</p>`).join(''), asked = [], seen = [];
  const f = await serve((q, r) => {
    seen.push(q.url);
    if (q.url === '/a') return r.end(rss([{ title: 'Velmar port begins six-month hydrogen crane trial', url: `${f.url}/page`, ago: 3, text: 'Short.' }, { title: 'Twelve schools pilot AI maths helper', url: `${f.url}/gone`, ago: 4, text: 'Teachers can see it.' }]));
    if (q.url === '/b') return r.end(rss([{ title: 'Hydrogen cranes start work at Velmar', url: 'https://b.example/c', ago: 4, text: 'Short.', full: long('Feed') }, { title: 'Comet nucleus splits, images show', url: 'https://b.example/d', ago: 5, text: 'Two pieces.', full: long('Comet') }]));
    if (q.url === '/page') return r.end(`<body><nav><p>Menu</p></nav><article>${long('Page')}</article></body>`);
    r.writeHead(404).end();
  });
  const ai = await serve(async (q, r) => { const p = JSON.parse(await body(q)).messages[1].content; asked.push(p); r.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(fakeAi(p)) } }] })); });
  const root = project({ a: f.url + '/a', b: f.url + '/b' }, { llm: { type: 'openai', base_url: ai.url, model: 'm' }, sources: { a: { text: 'page' }, b: { text: 'feed', licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' } } } });
  const { code, out } = await cli(root, ['run', '--date', DATE]);
  assert.equal(code, 0, out); assert.match(out, /Only the summary of "Twelve schools.*404/); assert.match(out, /fewer than the 10/);
  const w = asked.find((p) => p.includes('You write a morning news page')); for (const x of ['The Page port', 'The Feed port', 'The Comet port', 'Teachers can see it.']) assert.ok(w.includes(x), x);
  assert.ok(!w.includes('Menu')); assert.ok(!asked[0].includes('The Feed port'), 'choosing needs only the short text');
  const e = read(root, 'vi.json'); assert.equal(e.stories[0].body.length, 4); assert.deepEqual(e.stories.map((s) => s.sources.some((x) => x.whole)), [true, true, false]);
  assert.equal(e.stories[1].sources[0].licence.name, 'CC BY 4.0'); assert.ok(!JSON.stringify(e).includes('ran 14 cranes'));
  await cli(root, ['run', '--date', DATE]); assert.equal(seen.filter((u) => u === '/page').length, 1, 'a page is read once');
});

test('sync takes in the merged day and keeps other work', async () => {
  const root = project({ a: 'https://a.example/f' }), remote = tmp(), other = path.join(tmp(), 'c'), day = 'news/2026/12/26/vi.json';
  sh(remote, 'git', 'init', '-q', '--bare', '-b', 'main'); sh(root, 'git', 'init', '-q', '-b', 'main');
  const who = (d) => { for (const [k, v] of [['user.name', 't'], ['user.email', 't@example.com'], ['commit.gpgsign', 'false']]) sh(d, 'git', 'config', k, v); };
  who(root); sh(root, 'git', 'add', '.'); sh(root, 'git', 'commit', '-qm', 'start'); sh(root, 'git', 'remote', 'add', 'origin', remote); sh(root, 'git', 'push', '-q', 'origin', 'main');
  sh(root, 'git', 'clone', '-q', remote, other); who(other); fs.mkdirSync(path.join(other, 'news/2026/12/26'), { recursive: true }); fs.writeFileSync(path.join(other, day), '{"merged":1}'); sh(other, 'git', 'add', '.'); sh(other, 'git', 'commit', '-qm', 'day'); sh(other, 'git', 'push', '-q', 'origin', 'main');
  fs.mkdirSync(path.join(root, 'news/2026/12/26'), { recursive: true }); fs.writeFileSync(path.join(root, day), '{"mine":1}'); fs.mkdirSync(path.join(root, 'news/2026/12/27'), { recursive: true }); fs.writeFileSync(path.join(root, 'news/2026/12/27/vi.json'), '{"open":1}');
  const a = await cli(root, ['sync']); assert.match(a.out, /Up to date/, a.out);
  assert.equal(fs.readFileSync(path.join(root, day), 'utf8'), '{"merged":1}'); assert.equal(fs.readFileSync(path.join(root, 'news/2026/12/27/vi.json'), 'utf8'), '{"open":1}');
  fs.writeFileSync(path.join(root, 'x'), 'x'); sh(root, 'git', 'add', 'x'); sh(root, 'git', 'commit', '-qm', 'local'); fs.writeFileSync(path.join(other, 'y'), 'y'); sh(other, 'git', 'add', '.'); sh(other, 'git', 'commit', '-qm', 'y'); sh(other, 'git', 'push', '-q', 'origin', 'main');
  assert.match((await cli(root, ['sync'])).out, /was not updated/);
});

test('one story that never gets a usable answer costs only that story', async () => {
  const f = await feeds(), names = [], ai = await serve(async (q, r) => {
    const p = JSON.parse(await body(q)).messages[1].content, a = fakeAi(p, { mistake: false }), writing = p.includes('You write a morning news page');
    if (writing) names.push(a.stories.length);
    r.end(JSON.stringify({ choices: [{ message: { content: writing && p.includes('Comet nucleus') ? '{"stories": oops}' : JSON.stringify(a) } }] }));
  });
  const root = project({ a: f.url + '/a', b: f.url + '/b' }, { llm: { type: 'openai', base_url: ai.url, model: 'm' }, site: { min_stories: 2 } });
  const { code, out } = await cli(root, ['run', '--date', DATE]);
  assert.equal(code, 0, out); assert.deepEqual(names.sort(), [1, 1, 1, 1, 1, 3, 3, 3]);
  assert.deepEqual(read(root, 'vi.json').stories.map((s) => s.topic), ['climate', 'ai']); assert.match(read(root, 'run.json').languages.vi.dropped[0].why[0], /no usable answer/);
});
