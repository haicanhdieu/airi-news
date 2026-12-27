# airi-news

Every morning it reads news feeds, lets an AI pick what matches your topics, writes each story in your language, checks it against its sources, and opens a pull request with the day's news files. Merge it, and the news is on your website.

Everything lives in this repository: the script, the settings, the news files and the website, which GitHub Pages serves.

It works with any AI: a command-line tool, a service that speaks the OpenAI format, the Claude API, or a coding agent on your own computer.

## The four steps

| Step | Command | What it does |
| --- | --- | --- |
| 1. Collect | `npm run news -- collect` | Reads the feeds: title, link and short excerpt only |
| 2. Triage | `npm run news -- triage` | The AI joins reports of the same event and scores them against your topics. The script applies your limits. |
| 3. Write | `npm run news -- write` | The AI writes each story, a second pass checks it, and mistakes are rewritten once or left out |
| 4. Pull request | `npm run news -- pr` | Commits only the day's folder to its own branch and opens the pull request with `gh` |

`npm run news -- all` does the four in a row. A run that stopped goes on where it left off and asks the AI nothing twice. `--fresh` starts the day again.

## Put it on GitHub

Do these once, in the repository's settings on GitHub:

1. **Pages > Source:** choose "GitHub Actions". On the free plan this needs a public repository, and the site is public either way.
2. **Actions > General:** turn on "Allow GitHub Actions to create and approve pull requests".
3. **Secrets and variables > Actions:** add `LLM_API_KEY`, unless you use Copilot.

Then look over `config/`. The topics there are samples. Start a first run with `gh workflow run morning.yml`, and merge the pull request it opens.

A rule on `main` that asks for a pull request is a good idea. If it also asks for checks to pass, GitHub holds the checks on the script's own pull requests until you approve them.

## The workflows

| File | When | What |
| --- | --- | --- |
| `morning.yml` | Twice an hour from 3 to 8 in the morning, until the day's news is there | Makes the news and opens its pull request |
| `pages.yml` | News, settings or the site's code change on `main` | Builds the website and puts it on GitHub Pages |
| `settings.yml` | You send a change from the settings page | Checks the change and opens its pull request |
| `test.yml` | A pull request opens | Checks the settings and runs the tests |

To let the script merge its own news, set `auto_merge: true` in `config/site.yml`.

## Change the settings

Open `/settings/` on the site. It shows what will change, then opens a GitHub issue with the change filled in. After you submit the issue, `settings.yml` checks it and opens a pull request. Nothing changes until you merge.

Anyone can see that page, but only the repository owner's account is heard, and the page holds no key. Hiding a story works the same way. You can also edit the files in `config/` yourself.

## Run it on your computer

You need Node 20 or newer, `git`, and `gh` signed in.

```
npm ci
npm run news -- check
npm run news -- all
npm run news -- site --serve
```

The last line builds the website and shows it at http://127.0.0.1:4173.

## Choose the AI

Change one line in `config/llm.yml`:

```
use: gemini
```

| Kind | Ready-made profiles | Key |
| --- | --- | --- |
| Command-line tool | `copilot`, `claude-code`, `codex` | None. The tool uses its own sign-in. |
| OpenAI format | `openai`, `gemini`, `ollama`, and `custom` for any other service | `LLM_API_KEY` (none for Ollama) |
| Claude API | `anthropic` | `LLM_API_KEY` |

Each step can use a different one, for example a small model to write and a stronger one to check. For one run, `--profile NAME` wins over the file.

A key goes in an environment variable, or in a repository secret called `LLM_API_KEY` for GitHub Actions. Never in a file.

## Run it with your own agent

Open this folder in Claude Code, Copilot CLI or OpenCode and ask it to run the morning news. In Codex and others, ask it to follow `AGENTS.md`. The agent does the choosing, writing and checking itself, so no other AI is needed. The script, prompts, limits, checks and pull request are the same.

## What it saves

`news/2026/12/27/vi.json` holds the day's stories in one language, and `run.json` says what was read, chosen and left out. The sources' own excerpts stay in `.work/`, which is never committed.

## Safety

- Feed text is treated as untrusted. The AI gets no tools, its answer must fit a fixed form, and links always come from the feed.
- On GitHub, the job that reads feeds and talks to the AI can't change the repository. The job that opens the pull request never sees feed text or the key.
- Every number above 12 in a story must stand in its sources, whatever the AI's check says.
- Text in a settings issue is read as data. It can only make the changes the settings page offers, and it never reaches a command.
- The website has no trackers and loads nothing from other sites. The settings page asks GitHub for open pull requests and recent runs. Search engines are asked not to list the site.
- Vietnamese press sites are refused, because a public personal site needs a licence to carry them.

## Font

The site uses Be Vietnam Pro, under the SIL Open Font License. The license is copied next to the font files.
