const NAMED = { nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…', bull: '•', middot: '·', deg: '°', times: '×', eacute: 'é', euro: '€', pound: '£', yen: '¥', percnt: '%' };
const char = (n) => (n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' ');
const text = (x) => (x == null ? '' : typeof x === 'object' ? text(Array.isArray(x) ? x[0] : x['#']) : String(x));

/** Web text to one line of plain text. */
export function plain(s, max = 600) {
  const t = text(s)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (m, n) => char(Number(n))).replace(/&#x([0-9a-f]+);/gi, (m, n) => char(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m).replace(/&amp;/g, '&')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 40)) + '…';
}
export { text };
