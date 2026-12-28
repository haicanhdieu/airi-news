import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { stringify } from 'yaml';
import { buildSite } from '../src/site.mjs';
import { project } from './helpers.mjs';

const story = (id, over = {}) => ({ id, topic: 'ai', mark: 'one', headline: `Tin ${id}`, summary: 'Tóm tắt.', highlight: 'Ý chính.', why: 'Lý do.', sources: [{ name: 'Source A', lang: 'en', time: '2026-12-26T20:00:00.000Z', title: 'Original', url: 'https://a.example/1' }], ...over });
export function withNews(root, date, lang, stories, run = { sources_read: 5, sources_failed: [] }) {
  const d = path.join(root, 'news', ...date.split('-')); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, lang + '.json'), JSON.stringify({ date, lang, made_at: `${date}T21:12:00.000Z`, topics: { ai: 'AI', science: 'Khoa học' }, stories }));
  fs.writeFileSync(path.join(d, 'run.json'), JSON.stringify(run));
}
const build = (root) => { const { out } = buildSite(root, { repo: 'someone/airi-news' }); return (f) => fs.readFileSync(path.join(out, f), 'utf8'); };
const files = (d) => fs.readdirSync(d, { recursive: true }).map(String).filter((f) => f.endsWith('.html'));

test('an empty repository still gives a site', () => {
  const read = build(project({ a: 'https://a.example/feed' }));
  assert.match(read('index.html'), /Chưa có bản tin nào/);
  assert.match(read('404.html'), /href="\/airi-news\/assets\/style\.css"/);
});

test('pages, languages and links between them', () => {
  const root = project({ a: 'https://a.example/feed' }, { site: { languages: ['vi', 'en'] } });
  withNews(root, '2026-12-25', 'vi', [story('2026-12-25-00000001')]);
  withNews(root, '2026-12-27', 'vi', [story('2026-12-27-0000000a'), story('2026-12-27-0000000b', { topic: 'science' })]);
  withNews(root, '2026-12-27', 'en', [story('2026-12-27-0000000a', { headline: 'English one' })]);
  const read = build(root), out = path.join(root, '_site');
  assert.match(read('index.html'), /27 tháng 12/);
  assert.match(read('en/index.html'), /English one/);
  assert.match(read('en/2026/12/25/index.html'), /only in another language[\s\S]*lang="vi"/);
  assert.match(read('days/index.html'), /26 tháng 12[\s\S]*Không có bản tin[\s\S]*25 tháng 12/);
  // Every link to a page of the site leads to a page that exists.
  let n = 0;
  for (const f of files(out)) {
    if (f === '404.html') continue;
    for (const [, href] of read(f).matchAll(/href="([^"#]*)"/g)) {
      if (/^(https:|data:)/.test(href)) continue;
      const to = path.resolve(out, path.dirname(f), href, ...(/\.\w+$/.test(href) ? [] : ['index.html']));
      assert.ok(to.startsWith(out) && fs.existsSync(to), `${f} links to ${href}`); n++;
    }
  }
  assert.ok(n > 50);
});

test('text from outside never becomes HTML, and bad links are left out', () => {
  const root = project({ a: 'https://a.example/feed' }), evil = '</script><script>alert(1)</script>"\' onload=x';
  withNews(root, '2026-12-27', 'vi', [story('2026-12-27-0000000a', { headline: evil, summary: evil, highlight: evil, why: evil, sources: [{ name: evil, lang: 'en', time: null, title: evil, url: 'javascript:alert(1)' }] })]);
  const read = build(root);
  for (const f of files(path.join(root, '_site'))) {
    const html = read(f);
    assert.ok(!html.includes('<script>alert'), f); assert.ok(!html.includes('javascript:'), f);
    assert.match(html, /script-src 'self'/); assert.match(html, /name="robots" content="noindex"/);
  }
});

test('hidden stories leave the site, and a strange story id stops the build', () => {
  const root = project({ a: 'https://a.example/feed' });
  withNews(root, '2026-12-27', 'vi', [story('2026-12-27-0000000a'), story('2026-12-27-0000000b')]);
  withNews(root, '2026-12-26', 'vi', [story('2026-12-26-0000000c')]);
  fs.writeFileSync(path.join(root, 'config/hidden.yml'), stringify({ stories: ['2026-12-27-0000000a', '2026-12-26-0000000c'] }));
  const read = build(root), out = path.join(root, '_site');
  assert.ok(!read('index.html').includes('0000000a'));
  assert.ok(!fs.existsSync(path.join(out, '2026/12/27/0000000a')) && fs.existsSync(path.join(out, '2026/12/27/0000000b')));
  assert.ok(!fs.existsSync(path.join(out, '2026/12/26')));
  assert.match(read('settings/index.html'), /"hidden":\["2026-12-27-0000000a"/);
  withNews(root, '2026-12-27', 'vi', [story('2026-12-27-../../../x')]);
  assert.throws(() => buildSite(root), /not a story id/);
});

test('the source article is named and linked on the card and above the story', () => {
  const root = project({ a: 'https://a.example/feed' }), source = { name: 'Source A', lang: 'en', time: '2026-12-26T20:00:00.000Z', title: 'The original title', url: 'https://a.example/1', whole: true, author: 'A. Writer', licence: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' } };
  withNews(root, '2026-12-27', 'vi', [story('2026-12-27-0000000a', { body: ['Đoạn một.', 'Đoạn hai.'], sources: [source] }), story('2026-12-27-0000000b', { body: ['Chỉ có một đoạn.'], sources: [{ ...source, whole: false }] }), story('2026-12-27-0000000c')]);
  const read = build(root), page = read('2026/12/27/0000000a/index.html');
  assert.match(read('index.html'), /Bài gốc: <strong>Source A<\/strong> · <a href="https:\/\/a\.example\/1"[^>]*><span lang="en">The original title/);
  assert.ok(page.indexOf('The original title') < page.indexOf('Đoạn một.')); assert.match(page, /<p>Đoạn một\.<\/p>\s*<p>Đoạn hai\.<\/p>/);
  assert.match(page, /Tác giả: A\. Writer/); assert.match(page, /creativecommons\.org\/licenses\/by\/4\.0/); assert.doesNotMatch(page, /chỉ dùng được đoạn giới thiệu/);
  assert.match(read('2026/12/27/0000000b/index.html'), /chỉ dùng được đoạn giới thiệu/);
  assert.match(read('2026/12/27/0000000c/index.html'), /<p>Tóm tắt\.<\/p>/); // a story from before the body existed
});
