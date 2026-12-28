#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { collect } from './collect.mjs';
import { dueNow, editionDir, loadConfig, localNow } from './config.mjs';
import { createAsker, NeedAnswers, triage, workDir, write } from './pipeline.mjs';
import { openPullRequest, sync } from './publish.mjs';
import { answerIssue, handleIssue } from './settings.mjs';
import { buildSite, serveSite } from './site.mjs';

const HELP = `Usage: npm run news -- <command> [options]

  collect     1. read the feeds
  triage      2. let the AI pick the stories that match your topics
  write       3. let the AI write and check each story, then save the day's files
  pr          4. open a pull request with the day's files
  run         steps 1 to 3
  all         steps 1 to 4
  sync        take in what was merged on GitHub, before a new day
  due         say whether the scheduled run has work to do now
  check       check the settings files
  site        build the website into _site (add --serve to look at it on this computer)
  change      used by GitHub: read a settings issue and apply it to config/
  answer      used by GitHub: open its pull request, or say on the issue why not

Options
  --agent            you, a local agent, answer the AI steps (see .claude/skills/morning-news)
  --profile NAME     use another profile from config/llm.yml
  --date YYYY-MM-DD  the day of the edition (default: today in your time zone)
  --hours N          how far back to look
  --fresh            forget what was collected and answered for this day
  --dry-run          with pr: show the pull request without opening it`;

const say = (s) => console.log(s);

function due(cfg, date) {
  const [open, why] = dueNow(cfg.site);
  if (!open) return [false, why];
  if (fs.existsSync(path.join(cfg.root, editionDir(date)))) return [false, "today's news is already in the repository"];
  if (execFileSync('git', ['ls-remote', '--heads', 'origin', `news/${date}`], { cwd: cfg.root, encoding: 'utf8' }).trim()) return [false, "today's pull request is already there"];
  return [true, 'there is no edition for today yet'];
}

async function main() {
  const { values: o, positionals: [cmd] } = parseArgs({ allowPositionals: true, options: { agent: { type: 'boolean' }, profile: { type: 'string' }, date: { type: 'string' }, hours: { type: 'string' }, fresh: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, serve: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
  if (!cmd || o.help) return say(HELP);
  if (!['collect', 'triage', 'write', 'pr', 'run', 'all', 'sync', 'due', 'check', 'site', 'change', 'answer'].includes(cmd)) throw new Error(`Unknown command "${cmd}".\n\n${HELP}`);
  const cfg = loadConfig(process.env.NEWS_ROOT ?? process.cwd());
  if (cmd === 'check') return say(`The settings are fine: ${cfg.topics.length} topics, ${cfg.sources.length} sources, ${cfg.site.languages.join(', ')}.`);
  if (cmd === 'sync') return say(sync(cfg));
  if (cmd === 'site') {
    const b = buildSite(cfg.root);
    say(`The site is in ${path.relative(process.cwd(), b.out) || '.'}: ${b.days} days, latest ${b.latest ?? 'none yet'}.${b.repo ? '' : ' No GitHub repository was found, so the settings page can\'t send changes.'}`);
    if (o.serve) { await serveSite(b.out); say('Open http://127.0.0.1:4173 (Ctrl+C stops it).'); }
    return;
  }
  const change = path.join(cfg.root, '.work', 'change.json');
  if (cmd === 'change') {
    const r = await handleIssue(cfg.root, JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')));
    fs.mkdirSync(path.dirname(change), { recursive: true }); fs.writeFileSync(change, JSON.stringify(r, null, 2) + '\n');
    return say(`Issue ${r.number ?? ''}: ${r.status}.`);
  }
  if (cmd === 'answer') {
    const { url } = answerIssue(cfg.root, JSON.parse(fs.readFileSync(change, 'utf8')));
    return say(url ? `Pull request: ${url}` : 'No pull request was opened.');
  }
  const date = o.date ?? localNow(cfg.site.timezone).date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new Error('--date must look like 2026-12-27');
  const hours = o.hours === undefined ? undefined : Number(o.hours);
  if (hours !== undefined && !(hours > 0)) throw new Error('--hours must be a number above 0');
  if (cmd === 'due') {
    const [yes, why] = due(cfg, date);
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `due=${yes}\ndate=${date}\ndir=${editionDir(date)}\n`);
    return say(`${yes ? 'Yes' : 'No'}, ${why}.`);
  }
  const dir = workDir(cfg, date), itemsFile = path.join(dir, 'items.json');
  if (o.fresh) fs.rmSync(dir, { recursive: true, force: true });
  if (['collect', 'run', 'all'].includes(cmd)) {
    if (cmd !== 'collect' && fs.existsSync(itemsFile)) say(`1. Collect: already done for ${date}. Add --fresh to read the feeds again.`);
    else {
      const c = await collect(cfg, { date, hoursBack: hours });
      fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(itemsFile, JSON.stringify(c, null, 2) + '\n');
      say(`1. Collect: ${c.items.length} items from ${c.sources_ok} of ${cfg.sources.length} sources.`);
      for (const f of c.sources_failed) say(`   ${f.source} did not answer: ${f.why}`);
    }
  }
  if (['triage', 'write', 'run', 'all'].includes(cmd)) {
    const ask = createAsker(cfg, date, { agent: o.agent, profile: o.profile, log: say });
    const stories = await triage(cfg, date, ask);
    say(`2. Triage: chose ${stories.length} stories.`);
    for (const s of stories) say(`   ${String(s.score).padStart(3)}  ${s.topic.padEnd(10)} ${s.sources[0].title}`);
    if (cmd !== 'triage') {
      const { dir: out, run } = await write(cfg, date, stories, ask, { log: say });
      for (const [l, r] of Object.entries(run.languages)) say(`3. Write (${l}): ${r.stories} stories, ${r.rewritten} rewritten after the check, ${r.dropped.length} left out.`);
      const least = Math.min(...Object.values(run.languages).map((r) => r.stories));
      if (least < cfg.site.aim_stories) say(`   That is fewer than the ${cfg.site.aim_stories} you want. The sources had no more that fits your topics.`);
      say(`EDITION READY: ${path.relative(cfg.root, out)}`);
    }
  }
  if (['pr', 'all'].includes(cmd)) {
    const p = openPullRequest(cfg, date, { dryRun: o['dry-run'], log: say });
    if (o['dry-run']) say(`Branch: ${p.branch}\nTitle: ${p.title}\n\n${p.body}`);
    else say(p.unchanged ? '4. Pull request: this edition is already on the main branch.' : `4. Pull request: ${p.url}${p.merged ? ' (merged)' : ''}`);
  }
}

main().catch((e) => {
  if (e instanceof NeedAnswers) {
    const rel = (f) => path.relative(process.cwd(), f);
    say(`ANSWERS NEEDED: ${e.tasks.length}\n`);
    for (const t of e.tasks) say(`- read:  ${rel(t.file)}\n  write: ${rel(t.answer)}${t.problem ? `\n  the last answer was not usable: ${t.problem}` : ''}`);
    say('\nWrite each answer as one JSON object, then run the same command again.');
    return;
  }
  console.error(e.message);
  process.exitCode = 1;
});
