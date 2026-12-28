import { plain } from './text.mjs';

const MAX = 12_000;   // characters of one article that the AI gets to read
const BLOCK = /<(p|h2|h3|h4|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi;
const drop = (h) => h.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|svg|nav|header|footer|aside|figure|table|pre|button|select|template)\b[\s\S]*?<\/\1\s*>/gi, ' ');

function paragraphs(html) {
  const out = [];
  for (const [, tag, inner] of html.matchAll(BLOCK)) {
    // A list entry that is only a link is a menu or a "read more", not part of the story.
    if (tag.toLowerCase() === 'li' && plain(inner.replace(/<a\b[\s\S]*?<\/a\s*>/gi, ' '), MAX).length < 20) continue;
    const t = plain(inner, MAX);
    if (t && t !== out.at(-1)) out.push(t);
  }
  return out;
}

const cut = (rows) => {
  let n = 0; const out = [];
  for (const r of rows) { if (n + r.length > MAX) break; out.push(r); n += r.length + 1; }
  return out.join('\n');
};

/** The full text a feed carries, as plain paragraphs. */
export function feedText(html) {
  const clean = drop(String(html ?? '')), rows = paragraphs(clean);
  const all = cut(rows), rest = plain(clean, MAX);
  // Some feeds write text with line breaks and no paragraphs.
  return all.length * 2 > rest.length ? all : rest;
}

/** The story of a web page, without its menus. Looks in the article first, then in the main part, then anywhere. */
export function pageText(html) {
  const clean = drop(String(html ?? '')), parts = [];
  for (const re of [/<article\b[^>]*>[\s\S]*<\/article\s*>/i, /<div\b[^>]*\bid=["']article["'][^>]*>[\s\S]*/i, /<main\b[^>]*>[\s\S]*<\/main\s*>/i, /<body\b[^>]*>[\s\S]*/i]) {
    const m = clean.match(re); if (m) parts.push(cut(paragraphs(m[0])));
  }
  return parts.find((t) => t.length >= 800) ?? parts.sort((a, b) => b.length - a.length)[0] ?? '';
}
