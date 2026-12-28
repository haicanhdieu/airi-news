import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { editionDir } from './config.mjs';

const md = (s) => String(s).replace(/[\r\n]+/g, ' ').replace(/([\\`*_{}[\]()#+!|<>~])/g, '\\$1').replace(/@/g, '@\u200b');

export function prText(cfg, date) {
  const dir = path.join(cfg.root, editionDir(date)), langs = cfg.site.languages.filter((l) => fs.existsSync(path.join(dir, l + '.json')));
  if (!langs.length) throw new Error(`There is no edition for ${date} yet. Run "run" first.`);
  const e = JSON.parse(fs.readFileSync(path.join(dir, langs[0] + '.json'), 'utf8')), r = JSON.parse(fs.readFileSync(path.join(dir, 'run.json'), 'utf8'));
  const marks = { several: 'several sources', one: 'one source', disagree: 'sources disagree' };
  const body = [`${e.stories.length} stories for ${date}, in ${langs.join(', ')}. Merging adds them to the site's news files.`, ''];
  for (const [t, name] of Object.entries(e.topics)) {
    body.push(`### ${md(name)}`, '');
    for (const s of e.stories.filter((x) => x.topic === t)) body.push(`- **${md(s.headline)}** (${marks[s.mark]})`, `  ${md(s.summary)}`, ...s.sources.map((x) => `  From ${md(x.name)}${x.whole ? '' : ' (summary only)'}: [${md(x.title)}](<${x.url.replace(/[<>\s]/g, encodeURIComponent)}>)`));
    body.push('');
  }
  if (e.stories.length < (cfg.site.aim_stories ?? 0)) body.push(`Fewer than the ${cfg.site.aim_stories} stories you want: the sources had no more that fits your topics and passed the check.`, '');
  const lost = Object.entries(r.languages).flatMap(([l, x]) => x.dropped.map((d) => `- ${l}: ${md(d.title)}: ${md(d.why.join(' '))}`));
  if (lost.length) body.push('### Left out by the check', '', ...lost, '');
  if (r.sources_failed.length) body.push('### Sources that did not answer', '', ...r.sources_failed.map((f) => `- ${md(f.source)}: ${md(f.why)}`), '');
  const n = Object.values(r.languages).reduce((a, x) => a + x.rewritten, 0);
  body.push('---', '', `Read ${r.considered} items from ${r.sources_read} sources and chose ${r.chosen}. ${n} rewritten after the check. AI: ${md(r.ai.by.join(', ') || 'none')}${r.ai.calls ? `, ${r.ai.calls} calls` : ''}${r.ai.tokens_in ? `, ${r.ai.tokens_in} tokens in and ${r.ai.tokens_out} out` : ''}.`);
  return { title: `News for ${date}: ${e.stories.length} stories`, body: body.join('\n') + '\n' };
}

/** Brings this folder up to date before a new day: takes in what was merged on GitHub, and leaves unsaved work alone. */
export function sync(cfg) {
  const base = cfg.site.pull_request?.base ?? 'main', git = (...a) => execFileSync('git', a, { cwd: cfg.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('fetch', 'origin', base);
  if (git('branch', '--show-current') !== base) return `You are not on ${base}, so nothing was changed here. Stories from the last days may repeat.`;
  // A day made here stays as untracked files. Once it is merged, the merged copy takes its place.
  const merged = new Set(git('ls-tree', '-r', '--name-only', `origin/${base}`, '--', 'news').split('\n'));
  const mine = git('ls-files', '--others', '--exclude-standard', '--', 'news').split('\n').filter((f) => merged.has(f));
  const keep = fs.mkdtempSync(path.join(os.tmpdir(), 'news-sync-'));
  for (const f of mine) { fs.mkdirSync(path.dirname(path.join(keep, f)), { recursive: true }); fs.cpSync(path.join(cfg.root, f), path.join(keep, f)); fs.rmSync(path.join(cfg.root, f)); }
  try { git('merge', '--ff-only', `origin/${base}`); return `Up to date with ${base} on GitHub.`; }
  catch (e) {
    for (const f of mine) { fs.mkdirSync(path.dirname(path.join(cfg.root, f)), { recursive: true }); fs.cpSync(path.join(keep, f), path.join(cfg.root, f)); }
    return `This folder has work of its own, so it was not updated: ${(e.stderr || e.message).trim().split('\n')[0]}`;
  } finally { fs.rmSync(keep, { recursive: true, force: true }); }
}

/** Commits only the day's news folder, on its own branch, without touching the files you have open. */
export function openPullRequest(cfg, date, { dryRun = false, log = () => {} } = {}) {
  const { title, body } = prText(cfg, date), rel = editionDir(date), base = cfg.site.pull_request?.base ?? 'main', branch = `news/${date}`;
  if (dryRun) return { title, body, branch, url: null };
  const run = (cmd, args, cwd = cfg.root) => {
    try { return execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }
    catch (e) { throw new Error(e.code === 'ENOENT' ? `"${cmd}" isn't installed on this computer.` : `${cmd} ${args.slice(0, 2).join(' ')} failed: ${(e.stderr || e.message).trim()}`); }
  };
  const git = (...a) => run('git', a);
  git('fetch', 'origin', base);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'news-pr-')), tree = path.join(tmp, 'tree'), bodyFile = path.join(tmp, 'body.md');
  try {
    git('worktree', 'add', '--detach', tree, `origin/${base}`);
    fs.rmSync(path.join(tree, rel), { recursive: true, force: true });
    fs.cpSync(path.join(cfg.root, rel), path.join(tree, rel), { recursive: true });
    run('git', ['add', '--', rel], tree);
    if (!run('git', ['status', '--porcelain', '--', rel], tree)) return { title, branch, url: null, unchanged: true };
    run('git', ['commit', '-m', title], tree);
    // The branch belongs to this script alone, so a second run on the same day replaces it.
    run('git', ['push', '--force', 'origin', `HEAD:refs/heads/${branch}`], tree);
    fs.writeFileSync(bodyFile, body);
    const open = JSON.parse(run('gh', ['pr', 'list', '--head', branch, '--base', base, '--state', 'open', '--json', 'url']) || '[]');
    let url = open[0]?.url;
    if (url) { run('gh', ['pr', 'edit', url, '--title', title, '--body-file', bodyFile]); log('Updated the open pull request.'); }
    else url = run('gh', ['pr', 'create', '--base', base, '--head', branch, '--title', title, '--body-file', bodyFile]).split('\n').at(-1);
    let merged = false;
    if (cfg.site.pull_request?.auto_merge === true) { run('gh', ['pr', 'merge', url, '--squash', '--delete-branch']); merged = true; }
    // A merge made with the workflow's own token doesn't start other workflows, so the site build is started by hand.
    if (merged && process.env.GITHUB_ACTIONS === 'true') run('gh', ['workflow', 'run', 'pages.yml', '--ref', base]);
    return { title, body, branch, url, merged };
  } finally {
    try { git('worktree', 'remove', '--force', tree); } catch { /* it was never added */ }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
