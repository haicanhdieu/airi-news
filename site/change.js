// What the settings page sends, and what src/settings.mjs applies. No browser or Node parts here, so both can use it.
// A change is a short list of steps, so it still fits when the files moved on since the page was built.

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export const makeId = (name, taken) => {
  const s = (name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32).replace(/-+$/, '')) || 'item';
  let id = s;
  for (let n = 2; taken.includes(id); n++) id = `${s}-${n}`;
  return id;
};

/** The steps that turn the settings `a` into `b`. */
export function steps(a, b) {
  const out = [], T = ['name', 'about', 'include', 'exclude', 'max_stories', 'active'];
  for (const t of b.topics) {
    const o = a.topics.find((x) => x.id === t.id), set = {};
    for (const k of T) if (!o || !same(o[k], t[k])) set[k] = t[k];
    if (Object.keys(set).length) out.push({ do: o ? 'topic.set' : 'topic.add', id: t.id, ...set });
  }
  for (const o of a.topics) if (!b.topics.some((x) => x.id === o.id)) out.push({ do: 'topic.remove', id: o.id });
  // What the order would be without an explicit step: the old one, then the new topics.
  const plain = [...a.topics.filter((o) => b.topics.some((x) => x.id === o.id)), ...b.topics.filter((t) => !a.topics.some((x) => x.id === t.id))].map((x) => x.id);
  if (!same(plain, b.topics.map((x) => x.id))) out.push({ do: 'topic.order', ids: b.topics.map((x) => x.id) });
  for (const s of b.sources) {
    const o = a.sources.find((x) => x.id === s.id);
    if (!o) out.push({ do: 'source.add', id: s.id, name: s.name, feed: s.feed, lang: s.lang, terms: s.terms, active: s.active });
    else if (o.active !== s.active || o.terms !== s.terms) out.push({ do: 'source.set', id: s.id, active: s.active, ...(o.terms !== s.terms ? { terms: s.terms } : {}) });
  }
  const site = {};
  for (const k of ['languages', 'tone', 'keep_names', 'ready_by', 'days']) if (!same(a.site[k], b.site[k])) site[k] = b.site[k];
  if (Object.keys(site).length) out.push({ do: 'site.set', ...site });
  for (const id of b.hidden) if (!a.hidden.includes(id)) out.push({ do: 'story.hide', id });
  for (const id of a.hidden) if (!b.hidden.includes(id)) out.push({ do: 'story.show', id });
  return out;
}

export const TITLE = 'Settings change';

/** The issue text. `lines` are for people. The script reads only the block at the end. */
export const issueBody = (list, lines, request) => `${lines.map((l) => `- ${l.replace(/[\r\n`<>@]+/g, ' ')}`).join('\n')}\n\nPress the submit button below. A script then checks this change and opens a pull request.\n\n\`\`\`json\n${JSON.stringify({ v: 1, request, steps: list })}\n\`\`\`\n`;

export const LIMIT = 7000; // GitHub refuses a longer address
export function issueUrl(repo, body) {
  const u = `https://github.com/${repo}/issues/new?title=${encodeURIComponent(TITLE)}&body=${encodeURIComponent(body)}`;
  return u.length <= LIMIT ? u : null;
}
