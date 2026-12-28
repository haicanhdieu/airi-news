import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { feedText, pageText } from '../src/article.mjs';
import { cleanLink, collect, parseFeed, plain, readPage } from '../src/collect.mjs';
import { dueNow, feedProblem, localNow } from '../src/config.mjs';
import { parseJson } from '../src/llm.mjs';
import { numberProblems, pick, writeTask } from '../src/tasks.mjs';
import { REPO, rss, serve, tmp } from './helpers.mjs';

const src = { id: 's', name: 'S', feed: 'https://s.example/feed' };

test('reads RSS 2.0, RSS 1.0 and Atom', () => {
  const r2 = parseFeed('<rss><channel><item><title>A &amp; B</title><link>https://s.example/1</link><pubDate>Sat, 26 Dec 2026 12:47:54 EST</pubDate><description>&lt;b&gt;Hi&lt;/b&gt; there</description></item></channel></rss>', src);
  assert.equal(r2[0].title, 'A & B'); assert.equal(r2[0].published, '2026-12-26T17:47:54.000Z'); assert.equal(r2[0].excerpt, 'Hi there');
  const r1 = parseFeed('<rdf:RDF><channel/><item><title>T</title><link>https://s.example/2</link><dc:date>2026-12-26T00:00:00Z</dc:date></item></rdf:RDF>', src);
  assert.equal(r1[0].url, 'https://s.example/2');
  const a = parseFeed('<feed><entry><title type="html">T</title><link rel="self" href="https://s.example/x"/><link href="/3"/><updated>2026-12-26T00:00:00Z</updated><summary>S</summary></entry></feed>', src);
  assert.equal(a[0].url, 'https://s.example/3');
  assert.throws(() => parseFeed('<html><body>No</body></html>', src), /not an RSS/);
});

test('skips feed items whose link is not a public web page', () => {
  const x = (l) => parseFeed(`<rss><channel><item><title>T</title><link>${l}</link></item></channel></rss>`, src).length;
  assert.equal(x('javascript:alert(1)'), 0); assert.equal(x('http://127.0.0.1/admin'), 0); assert.equal(x('https://vnexpress.vn/a'), 0); assert.equal(x('http://ok.example/a'), 1);
});

test('turns feed text into short plain text', () => {
  assert.equal(plain('<script>x()</script><p>One</p><p>Two&nbsp;&#8217;s</p>'), 'One Two ’s');
  assert.ok(plain('word '.repeat(400)).length <= 601);
  assert.equal(cleanLink('https://s.example/a?utm_source=x&id=2#top'), 'https://s.example/a?id=2');
});

test('refuses feeds that are private, not https or Vietnamese', () => {
  for (const u of ['http://a.example/f', 'https://localhost/f', 'https://192.168.1.4/f', 'https://[::1]/f', 'https://tuoitre.vn/rss', 'nonsense']) assert.ok(feedProblem(u), u);
  assert.equal(feedProblem('https://globalvoices.org/feed/'), null);
});

test('finds the JSON in a chatty answer', () => {
  assert.deepEqual(parseJson('<think>{no}</think>Sure!\n```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseJson('{"body":["Nhóm gọi đó là "proof by AI", và nói:\n "chưa ai hiểu".","Hai"],"why":"x"}'), { body: ['Nhóm gọi đó là "proof by AI", và nói:\n "chưa ai hiểu".', 'Hai'], why: 'x' });
  assert.deepEqual(parseJson('{"a":{"b":1}}\n{"a":{"b":1}}'), { a: { b: 1 } });
  assert.throws(() => parseJson('no'), /no JSON/); assert.throws(() => parseJson('{"a":}'), /not valid JSON/);
});

test('finds numbers that the sources do not have', () => {
  const s = { sources: [{ title: 'Port tests 14 cranes', excerpt: 'It cost 1.5 million and 300,000 people live there. Twenty towns. About 1,112°F.', published: '2026-12-26T00:00:00Z' }] };
  const p = (summary) => numberProblems(s, { headline: '', summary, highlight: '', why: '' });
  assert.deepEqual(p('14 cần cẩu, 1,5 triệu, 300.000 người, 300 nghìn người, 20 thị trấn, năm 2026, 1.112 độ, 6 tháng'), []);
  assert.equal(p('15 cần cẩu và 2,5 triệu').length, 2);
});

test('applies the limits per topic and per day', () => {
  const cfg = { topics: [{ id: 'a', max_stories: 1 }, { id: 'b', max_stories: 3 }], site: { max_stories: 3 } };
  const s = (topic, score) => ({ topic, score, items: ['x'] });
  assert.deepEqual(pick(cfg, [s('b', 50), s('a', 90), s('a', 80), s('b', 95), s('b', 20), s('b', 60), s('b', 55)]).map((x) => x.score), [95, 90, 60]);
});

test('knows the date and time in Vietnam', () => {
  assert.deepEqual(localNow('Asia/Ho_Chi_Minh', new Date('2026-12-26T20:47:00Z')), { date: '2026-12-27', day: 'sun', minutes: 227 });
});

test('starts at 03:47 for a 06:00 page, and only on your days', () => {
  const site = { timezone: 'Asia/Ho_Chi_Minh', ready_by: '06:00', days: ['sun'] }, at = (t, x = site) => dueNow(x, new Date(`2026-12-27T${t}:00+07:00`))[0];
  assert.deepEqual(['03:17', '03:47', '05:47', '06:17'].map((t) => at(t)), [false, true, true, false]);
  assert.equal(at('04:47', { ...site, ready_by: '08:00' }), false); assert.equal(at('04:17', { ...site, days: ['mon'] }), false);
});

const para = (n) => `<p>Paragraph ${n} says something real &amp; useful about the crane trial at the port, &ldquo;as planned&rdquo;. ${'More words here. '.repeat(12)}</p>`;
const five = [1, 2, 3, 4, 5].map(para).join('');

test('finds the story on a web page and leaves the menus out', () => {
  const menu = '<nav><p>Menu home</p></nav><ul><li><a href="/x">Contact us and more</a></li></ul>', foot = '<footer><p>All rights reserved</p></footer><script>bad()</script>';
  for (const html of [`<body>${menu}<main><h2>Side news</h2><article><h2>Head</h2>${five}</article></main>${foot}</body>`, `<body>${menu}<div id="article">${five}</div>${foot}`, `<body>${menu}<div>${five}</div>${foot}</body>`]) {
    const t = pageText(html);
    assert.match(t, /Paragraph 1 says something real & useful .* “as planned”/); assert.match(t, /Paragraph 5/); assert.equal(t.split('\n').filter((l) => l.startsWith('Paragraph')).length, 5);
    assert.doesNotMatch(t, /Menu home|Contact us|rights reserved|bad\(/);
  }
  assert.ok(pageText(`<main>${five.repeat(40)}</main>`).length <= 12_000);
  assert.equal(feedText('Just text\n\nwith breaks'), 'Just text with breaks');
});

test('reads the whole article from a feed only when the source allows it', () => {
  const xml = `<rss><channel><item><title>T</title><link>https://s.example/1</link><dc:creator>A. Writer</dc:creator><description>Short.</description><content:encoded><![CDATA[${five}]]></content:encoded></item><item><title>Old</title><link>https://s.example/2</link><arxiv:announce_type>replace-cross</arxiv:announce_type></item></channel></rss>`;
  const [a, ...none] = parseFeed(xml, { ...src, text: 'feed' }), [b] = parseFeed(xml, src);
  assert.equal(none.length, 0); assert.ok(a.whole); assert.match(a.text, /Paragraph 5/); assert.equal(a.excerpt, 'Short.'); assert.equal(a.author, 'A. Writer');
  assert.ok(!b.whole); assert.equal(b.text, 'Short.');
  // Long posts are full of escaped characters, and the feed reader must not stop at them.
  const big = parseFeed(`<rss><channel><item><title>T</title><link>https://s.example/1</link><description>${'&lt;p&gt;A &amp;amp; B&lt;/p&gt;'.repeat(20_000)}</description></item></channel></rss>`, { ...src, text: 'feed' });
  assert.match(big[0].text, /^A & B/);
});

test('reads an article page, and only on the source’s own site', async () => {
  process.env.NEWS_ALLOW_LOCAL = '1';
  const s = await serve((q, r) => (q.url === '/away' ? r.writeHead(302, { location: 'https://elsewhere.example/' }).end() : r.end(`<body><main>${five}</main></body>`)));
  try {
    assert.match(await readPage({ url: s.url + '/a' }, { feed: s.url + '/feed' }), /Paragraph 5/);
    await assert.rejects(readPage({ url: 'https://other.example/a' }, { feed: s.url + '/feed' }), /own site/);
  } finally { await s.close(); delete process.env.NEWS_ALLOW_LOCAL; }
});

test('on a quiet day each source brings a few older stories, never ones already shown', async () => {
  process.env.NEWS_ALLOW_LOCAL = '1';
  const item = (n, ago) => ({ title: `S${n}`, url: `https://a.example/${n}`, ago, text: 'x' }), s = await serve((q, r) => r.end(rss(q.url === '/quiet' ? [item(1, 5), item(2, 60), item(3, 80), item(4, 100), item(5, 120), item(6, 300)] : Array.from({ length: 9 }, (_, n) => item(`b${n}`, n < 6 ? n + 1 : 70)))));
  const root = tmp(), dir = path.join(root, 'news/2026/12/26'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'vi.json'), JSON.stringify({ stories: [{ sources: [{ url: 'https://a.example/2' }] }] }));
  try {
    const c = await collect({ root, sources: ['quiet', 'busy'].map((id) => ({ id, name: id, feed: `${s.url}/${id}` })), site: { hours_back: 36, quiet_days_back: 7, min_per_source: 4, max_candidates: 99 } }, { date: '2026-12-28' });
    const of = (id) => c.items.filter((i) => i.source === id).map((i) => i.title);
    assert.deepEqual(of('quiet'), ['S1', 'S3', 'S4', 'S5']); assert.deepEqual(of('busy'), ['Sb0', 'Sb1', 'Sb2', 'Sb3', 'Sb4', 'Sb5']);
  } finally { await s.close(); delete process.env.NEWS_ALLOW_LOCAL; }
});

test('fills a thin day past the topic limits, but not past a source’s limit', () => {
  const cfg = { topics: [{ id: 'a', max_stories: 2 }], sources: [{ id: 'x', max_stories: 1 }, { id: 'y' }], site: { max_stories: 15, aim_stories: 4 } };
  const all = [90, 85, 80, 75, 70, 65, 60, 55, 50, 45].map((score, n) => ({ topic: 'a', score, items: [n], from: n < 3 ? 'x' : 'y' }));
  const got = pick(cfg, all, (s) => [s.from]);
  assert.deepEqual(got.map((s) => s.score), [90, 75, 70, 65, 60, 55, 50]);
});

test('sends back a body that is too short for a whole article', () => {
  const s = { id: '1', sources: [{ id: 'i', title: 'T', excerpt: 'E', text: 'long '.repeat(900), whole: true }] }, cfg = { root: REPO, site: { tone: 'neutral' } };
  const answer = (n, body = [Array(n).fill('từ').join(' ')]) => ({ stories: [{ id: '1', headline: 'h', summary: 's', highlight: 'h', why: 'w', body, disagree: [] }] });
  const t = writeTask(cfg, 'vi', [s], 1);
  assert.throws(() => t.validate(answer(30)), /only 30 words/); assert.throws(() => t.validate(answer(900)), /900 words/); assert.throws(() => t.validate(answer(0, undefined)), /list of paragraphs/); assert.throws(() => t.validate(answer(0, ['<b>x</b>'])), /no HTML/);
  assert.equal(t.validate(answer(300))[0].body.length, 1);
  assert.equal(writeTask(cfg, 'vi', [{ ...s, sources: [{ ...s.sources[0], text: 'a '.repeat(100) }] }], 1).validate(answer(60))[0].body.length, 1);
  assert.equal(writeTask(cfg, 'vi', [{ ...s, sources: [{ ...s.sources[0], whole: false }] }], 1).validate(answer(30))[0].body.length, 1);
});
