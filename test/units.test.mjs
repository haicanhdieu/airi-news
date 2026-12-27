import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanLink, parseFeed, plain } from '../src/collect.mjs';
import { dueNow, feedProblem, localNow } from '../src/config.mjs';
import { parseJson } from '../src/llm.mjs';
import { numberProblems, pick } from '../src/tasks.mjs';
import { prText } from '../src/publish.mjs';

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
