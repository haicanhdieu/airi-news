import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGUAGES, loadConfig, localName, readConfigFiles } from './config.mjs';
import { uiLang, words } from './strings.mjs';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const web = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
const inline = (o) => JSON.stringify(o).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const slug = (s) => s.id.slice(11);
const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** Every saved day, newest first, without hidden stories: [{ date, editions: { vi: {...} }, run }] */
export function readDays(root, hidden = []) {
  const base = path.join(root, 'news'), out = [], hide = new Set(hidden);
  const dirs = (d, re) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter((x) => x.isDirectory() && re.test(x.name)).map((x) => x.name) : []);
  for (const y of dirs(base, /^\d{4}$/)) for (const m of dirs(path.join(base, y), /^\d{2}$/)) for (const d of dirs(path.join(base, y, m), /^\d{2}$/)) {
    const dir = path.join(base, y, m, d), date = `${y}-${m}-${d}`, day = { date, editions: {}, run: null };
    for (const f of fs.readdirSync(dir)) {
      if (!/^[A-Za-z-]+\.json$/.test(f)) continue;
      const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      if (f === 'run.json') { day.run = j; continue; }
      for (const s of j.stories) if (!/^\d{4}-\d{2}-\d{2}-[0-9a-f]{8}$/.test(s.id)) throw new Error(`${path.relative(root, path.join(dir, f))}: "${s.id}" is not a story id`);
      const stories = j.stories.filter((s) => !hide.has(s.id));
      if (stories.length) day.editions[f.slice(0, -5)] = { ...j, stories };
    }
    if (Object.keys(day.editions).length) out.push(day);
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** owner/name of the repository: from GitHub Actions, or from this folder's git remote. */
export function repoName(root) {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  try {
    const m = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().match(/[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?$/);
    return m ? `${m[1]}/${m[2]}` : '';
  } catch { return ''; }
}

export function buildSite(root, { out = path.join(root, '_site'), repo = repoName(root) } = {}) {
  const cfg = loadConfig(root), files = readConfigFiles(root), { languages, timezone, ready_by, days: runDays } = cfg.site;
  const days = readDays(root, files.hidden?.stories), main = languages[0], latest = days[0];
  fs.rmSync(out, { recursive: true, force: true });
  const save = (rel, text) => { const f = path.join(out, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };

  const root_ = (l) => (l === main ? '' : l + '/');
  const up = (rel) => '../'.repeat(rel.split('/').length - 1) || './';
  const dayPath = (l, d) => root_(l) + d.replaceAll('-', '/') + '/';
  const fmt = (l, o) => new Intl.DateTimeFormat(l, { timeZone: 'UTC', ...o });
  const dayName = (l, d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => cap(fmt(l, o).format(new Date(d)));
  const clock = (l, iso, o = {}) => new Intl.DateTimeFormat(l, { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...o }).format(new Date(iso));
  const langName = (l, inLang) => cap(new Intl.DisplayNames([inLang], { type: 'language' }).of(l));
  // A day that was never written in this language is shown in one it has.
  const edition = (day, l) => { const has = day.editions[l] ? l : day.editions[main] ? main : Object.keys(day.editions)[0]; return { ...day.editions[has], lang: has }; };

  const shell = ({ lang, rel, title, body, script, twin, connect = '', here = '' }) => {
    const w = words(lang), r = up(rel), home = r + root_(lang);
    return `<!doctype html>
<html lang="${esc(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; font-src 'self'; script-src 'self'; img-src 'self' data:${connect}; base-uri 'none'; form-action 'none'">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<title>${esc(title)}</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="${r}assets/fonts.css">
<link rel="stylesheet" href="${r}assets/style.css">
${script ? `<script type="module" src="${r}assets/${script}"></script>` : ''}
</head>
<body>
<div class="wrap">
<a class="skip" href="#main">${esc(w.skip)}</a>
${here === 'settings' ? '' : `<header class="head">
<a class="brand" href="${home}">${esc(w.site)}</a>
${languages.length > 1 ? `<nav class="row right" aria-label="${esc(w.languages)}">${languages.map((l) => `<a class="chip lang" lang="${esc(l)}" hreflang="${esc(l)}" href="${r}${twin(l)}" aria-label="${esc(langName(l, l))}"${l === lang ? ' aria-current="true"' : ''}>${esc(l.toUpperCase())}</a>`).join('')}</nav>` : ''}
<nav class="row" aria-label="${esc(w.pages)}"><a class="chip" href="${home}"${here === 'today' ? ' aria-current="page"' : ''}>${esc(w.today)}</a><a class="chip" href="${home}days/"${here === 'days' ? ' aria-current="page"' : ''}>${esc(w.past)}</a></nav>
</header>`}
${body}
${here === 'settings' ? '' : `<footer class="foot"><p class="muted max640">${esc(w.footer)}</p><a class="link" href="${r}settings/">${esc(w.owner)}</a></footer>`}
</div>
</body>
</html>
`;
  };

  for (const lang of languages) {
    const w = words(lang), base = root_(lang);
    const inLang = (e) => (e.lang === lang ? '' : ` lang="${esc(e.lang)}"`);
    const badge = (s) => `<div class="row"><span class="topic">${esc(s.topicName)}</span><span class="badge ${{ several: 'good', disagree: 'amber' }[s.mark] ?? ''}">${esc(w.mark[s.mark] ?? w.mark.one)}</span></div>`;
    // Which article a story comes from: the site, and the article's own title as a link to it.
    const from = (s) => { const x = s.sources[0], u = web(x.url), title = `<span lang="${esc(x.lang)}">${esc(x.title)}</span>`, more = new Set(s.sources.map((y) => y.url)).size - 1; return `<p class="from">${esc(w.sources)}: <strong>${esc(x.name)}</strong> · ${u ? `<a href="${esc(u)}" rel="noopener noreferrer">${title}</a>` : title}${more ? ` ${esc(w.more(more))}` : ''}</p>`; };
    const sourceBox = (s) => `<section class="col8" aria-label="${esc(w.sources)}"><h2 class="label">${esc(w.sources)}</h2>
${s.sources.map((x) => { const u = web(x.url), lic = x.licence && web(x.licence.url); return `<div class="rowb source"><div class="grow"><strong>${esc(x.name)}</strong><p lang="${esc(x.lang)}">${esc(x.title)}</p><p class="muted">${esc([x.author && w.by(x.author), langName(x.lang || 'en', lang), x.time && clock(lang, x.time, { day: 'numeric', month: 'long' })].filter(Boolean).join(' · '))}${lic ? ` · <a href="${esc(lic)}" rel="noopener noreferrer">${esc(x.licence.name)}</a>` : ''}</p></div>${u ? `<a class="btn2" href="${esc(u)}" rel="noopener noreferrer" aria-label="${esc(w.original)}: ${esc(x.title)}">${esc(w.original)}</a>` : ''}</div>`; }).join('\n')}
</section>`;
    const paragraphs = (s) => (s.body?.length ? s.body : [s.summary]);
    const minutes = (list) => Math.max(1, Math.round(list.reduce((n, s) => n + `${s.summary} ${(s.body ?? []).join(' ')}`.split(/\s+/).length, 0) / 230));

    const dayPage = (day, rel, isLatest) => {
      const e = edition(day, lang), r = up(rel), list = e.stories.map((s) => ({ ...s, topicName: e.topics[s.topic] ?? s.topic, href: `${r}${dayPath(lang, day.date)}${slug(s)}/` }));
      const n = list.length, topics = Object.entries(e.topics).map(([id, name]) => [id, name, list.filter((s) => s.topic === id).length]).filter((x) => x[2]);
      const failed = day.run?.sources_failed?.length ?? 0, short = failed > 0 && (n < 5 || failed > (day.run.sources_read ?? 0) / 2);
      const monday = addDays(day.date, -((new Date(day.date).getUTCDay() + 6) % 7));
      const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((d) => {
        const inside = `<small>${esc(fmt(lang, { weekday: 'short' }).format(new Date(d)))}</small><b>${Number(d.slice(8))}</b>`, label = esc(dayName(lang, d));
        if (d === day.date) return `<a class="chip day" href="${r}${dayPath(lang, d)}" aria-label="${label}" aria-current="page">${inside}</a>`;
        return days.some((x) => x.date === d) ? `<a class="chip day" href="${r}${dayPath(lang, d)}" aria-label="${label}">${inside}</a>` : `<span class="chip day off" role="img" aria-label="${label}: ${esc(d > latest.date ? w.later : w.gap)}">${inside}</span>`;
      }).join('');
      const foot = (s) => `<div class="col8 push">${from(s)}<a class="link" href="${s.href}" aria-label="${esc(w.open)}: ${esc(s.headline)}">${esc(w.open)}</a></div>`;
      const [first, ...rest] = list, L = inLang(e);
      return `<main id="main" class="col28">
<div class="rowb">
<div class="col8"><h1>${esc(dayName(lang, day.date))}</h1><p class="muted">${esc(w.meta(clock(lang, e.made_at), n, minutes(list)))}</p></div>
<nav class="week" aria-label="${esc(w.pickday)}">${week}</nav>
</div>
${isLatest ? `<div class="warn" role="status" hidden data-late data-date="${day.date}" data-zone="${esc(timezone)}" data-ready="${esc(ready_by)}" data-days="${esc(runDays.join(' '))}"><strong>${esc(w.lateT)}</strong><span>${esc(w.lateB)}</span></div>` : ''}
${short ? `<div class="warn"><strong>${esc(w.shortT)}</strong><span>${esc(w.shortB)}</span></div>` : ''}
${L ? `<p class="muted">${esc(w.otherLang)}</p>` : ''}
<section class="col" aria-label="${esc(w.brief)}"${L}>
${n > 2 ? `<h2 lang="${esc(lang)}">${esc(w.brief)}</h2>` : ''}
${list.slice(0, 3).map((s) => `<p class="brief"><a class="plainlink" href="${s.href}"><span class="hl">${esc(s.highlight)}</span></a></p>`).join('\n')}
</section>
${topics.length > 1 ? `<div class="row" role="group" aria-label="${esc(w.filter)}" data-filters hidden><button type="button" class="chip" aria-pressed="true">${esc(w.all)} (${n})</button>${topics.map(([id, name, c]) => `<button type="button" class="chip" aria-pressed="false" data-topic="${esc(id)}">${esc(name)} (${c})</button>`).join('')}</div>` : ''}
<article class="first" data-topic="${esc(first.topic)}"${L}>
<div class="col">${badge(first)}<h2 class="lead"><a class="plainlink" href="${first.href}">${esc(first.headline)}</a></h2></div>
<div class="col"><p class="big">${esc(first.summary)}</p><p><span class="hl">${esc(first.highlight)}</span></p>${foot(first)}</div>
</article>
<div class="grid">
${rest.map((s) => `<article class="card" data-topic="${esc(s.topic)}"${L}>${badge(s)}<h3><a class="plainlink" href="${s.href}">${esc(s.headline)}</a></h3><p>${esc(s.summary)}</p><p><span class="hl">${esc(s.highlight)}</span></p>${foot(s)}</article>`).join('\n')}
</div>
</main>`;
    };

    // The front page: the latest day, or a welcome when there is none.
    save(base + 'index.html', shell({
      lang, rel: base + 'index.html', title: w.site, here: 'today', script: 'reader.js', twin: root_,
      body: latest ? dayPage(latest, base + 'index.html', true) : `<main id="main"><div class="card"><h1 class="small">${esc(w.noneT)}</h1><p>${esc(w.noneB)}</p></div></main>`,
    }));

    for (const day of days) {
      const e = edition(day, lang), rel = dayPath(lang, day.date) + 'index.html';
      save(rel, shell({ lang, rel, title: `${dayName(lang, day.date)} · ${w.site}`, script: 'reader.js', twin: (l) => dayPath(l, day.date), body: dayPage(day, rel, false) }));
      e.stories.forEach((s, i) => {
        const at = `${dayPath(lang, day.date)}${slug(s)}/index.html`, r = up(at), to = (n) => e.stories[n] && `${r}${dayPath(lang, day.date)}${slug(e.stories[n])}/`;
        const times = s.sources.map((x) => x.time).filter(Boolean).sort();
        const has = (l) => edition(day, l).stories.some((x) => x.id === s.id);
        save(at, shell({
          lang, rel: at, title: `${s.headline} · ${w.site}`, twin: (l) => dayPath(l, day.date) + (has(l) ? slug(s) + '/' : ''),
          body: `<main id="main" class="col24 narrow">
<div><a class="link" href="${r}${dayPath(lang, day.date)}">${esc(w.back)}</a></div>
<div class="col">${badge({ ...s, topicName: e.topics[s.topic] ?? s.topic })}<h1 class="story"${inLang(e)}>${esc(s.headline)}</h1>
${times.length ? `<p class="muted">${esc(w.when(clock(lang, times.at(-1), { day: 'numeric', month: 'long' })))}</p>` : ''}</div>
${sourceBox(s)}
<p class="point"${inLang(e)}><span class="hl">${esc(s.highlight)}</span></p>
<div class="body"${inLang(e)}>${paragraphs(s).map((t) => `<p>${esc(t)}</p>`).join('\n')}</div>
${s.body?.length && !s.sources.some((x) => x.whole) ? `<p class="muted">${esc(w.shortNote)}</p>` : ''}
<section class="col8"><h2>${esc(w.why)}</h2><p class="big"${inLang(e)}>${esc(s.why)}</p></section>
${s.disagree?.length ? `<section class="col"><h2>${esc(w.disagree)}</h2><div class="grid2"${inLang(e)}>${s.disagree.map((x) => `<div class="says"><strong>${esc(x.source)}</strong><p>${esc(x.says)}</p></div>`).join('')}</div><p class="muted">${esc(w.disagreeNote)}</p></section>` : ''}
${s.mark === 'one' ? `<p class="muted">${esc(w.oneNote)}</p>` : ''}
<p class="muted">${esc(s.sources.some((x) => x.whole) ? w.aiFull : w.aiNote)}</p>
<nav class="rowb">${to(i - 1) ? `<a class="btn2" href="${to(i - 1)}">${esc(w.prev)}</a>` : '<span></span>'}${to(i + 1) ? `<a class="btn2" href="${to(i + 1)}">${esc(w.next)}</a>` : ''}</nav>
</main>`,
        }));
      });
    }

    // Past days, with the days in between that have no bulletin.
    const rows = [];
    for (let d = latest?.date; d && d >= days.at(-1).date; d = addDays(d, -1)) if (d !== latest.date) rows.push([d, days.find((x) => x.date === d)]);
    const rel = base + 'days/index.html', r = up(rel);
    save(rel, shell({
      lang, rel, title: `${w.past} · ${w.site}`, here: 'days', twin: (l) => root_(l) + 'days/',
      body: `<main id="main" class="col"><h1>${esc(w.past)}</h1>${rows.length ? '' : `<p>${esc(w.noPast)}</p>`}
${rows.map(([d, day]) => { const e = day && edition(day, lang); return `<div class="card tight"><div class="rowb"><h2>${esc(dayName(lang, d))}</h2><span class="badge">${esc(e ? w.stories(e.stories.length) : w.gap)}</span></div>${e ? `<p${inLang(e)}>${esc(e.stories[0].headline)}</p><div><a class="link" href="${r}${dayPath(lang, d)}" aria-label="${esc(w.openDay)}: ${esc(dayName(lang, d))}">${esc(w.openDay)}</a></div>` : ''}</div>`; }).join('\n')}
</main>`,
    }));
  }

  // The settings page. Everything in it is already public in the repository.
  const e = latest && edition(latest, main), hidden = files.hidden?.stories ?? [];
  const known = readDays(root).flatMap((d) => edition(d, main).stories.map((s) => [s.id, s.headline]));
  const data = {
    repo, base: cfg.site.pull_request?.base ?? 'main', main, ui: uiLang(main), zone: timezone, languages: LANGUAGES,
    topics: files.topics.topics.map((t) => ({ id: t.id, name: localName(t.name, main), about: t.about ?? '', include: t.include ?? [], exclude: t.exclude ?? [], max_stories: t.max_stories, active: t.active !== false })),
    sources: files.sources.sources.map((s) => ({ id: s.id, name: s.name, feed: s.feed, lang: s.lang ?? 'en', terms: s.terms, active: s.active !== false })),
    site: { languages, tone: cfg.site.tone, keep_names: cfg.site.keep_names !== false, ready_by, days: runDays },
    hidden, stories: [...(e?.stories ?? []).map((s) => ({ id: s.id, headline: s.headline })), ...known.filter(([id]) => hidden.includes(id)).map(([id, headline]) => ({ id, headline }))],
  };
  save('settings/index.html', shell({
    lang: main, rel: 'settings/index.html', title: `${uiLang(main) === 'vi' ? 'Cài đặt' : 'Settings'} · ${words(main).site}`, here: 'settings', script: 'settings.js', connect: '; connect-src https://api.github.com', twin: root_,
    body: `<div id="app" class="col28"><noscript><p class="card">This page needs JavaScript. You can also edit the files in config/ on GitHub.</p></noscript></div>\n<script type="application/json" id="data">${inline(data)}</script>`,
  }));

  // A missing page can be at any depth, so this one needs the site's full path.
  const w = words(main), at = `/${repo.split('/')[1] && !/\.github\.io$/i.test(repo) ? repo.split('/')[1] + '/' : ''}`;
  save('404.html', shell({ lang: main, rel: '404.html', title: `${w.notFound} · ${w.site}`, twin: root_, body: `<main id="main"><div class="card"><h1 class="small">${esc(w.notFound)}</h1><div><a class="btn" href="./">${esc(w.goHome)}</a></div></div></main>` }).replaceAll('"./', `"${at}`));

  for (const f of ['style.css', 'reader.js', 'settings.js', 'change.js']) save('assets/' + f, fs.readFileSync(path.join(HERE, 'site', f), 'utf8'));
  const font = path.join(HERE, 'node_modules/@fontsource/be-vietnam-pro');
  let css = '';
  for (const n of [400, 600, 700, 800]) css += fs.readFileSync(path.join(font, `${n}.css`), 'utf8').replaceAll('./files/', 'fonts/') + '\n';
  save('assets/fonts.css', css);
  fs.mkdirSync(path.join(out, 'assets/fonts'), { recursive: true });
  for (const [, f] of css.matchAll(/url\(fonts\/([\w.-]+)\)/g)) fs.copyFileSync(path.join(font, 'files', f), path.join(out, 'assets/fonts', f));
  fs.copyFileSync(path.join(font, 'LICENSE'), path.join(out, 'assets/fonts/LICENSE.txt'));
  save('.nojekyll', '');
  return { out, days: days.length, latest: latest?.date ?? null, repo };
}

/** A small server to look at the built site on this computer. */
export function serveSite(dir, port = 4173) {
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2' };
  const s = http.createServer((q, a) => {
    let f = path.join(dir, path.normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)));
    if (f.startsWith(dir) && fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    const ok = f.startsWith(dir) && fs.existsSync(f);
    a.writeHead(ok ? 200 : 404, { 'content-type': types[ok ? path.extname(f) : '.html'] ?? 'application/octet-stream' });
    a.end(fs.readFileSync(ok ? f : path.join(dir, '404.html')));
  });
  return new Promise((r) => s.listen(port, '127.0.0.1', () => r(s)));
}
