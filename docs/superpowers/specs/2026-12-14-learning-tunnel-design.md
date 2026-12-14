# learning-tunnel: design

Status: approved approach, design under review (2026-12-14)
Owner: TheMeinerLP · License: MIT · Public repository `TheMeinerLP/learning-tunnel`

## Intent

`learning-tunnel` is a Claude Code mod (a plugin of TypeScript function hooks). It turns a Claude Code session into a focused learning session, the *tunnel*, for anyone who uses Claude Code to learn something: a programming language, a framework, a concept.

It grew out of a personal tool built for one learner. That learner could not let go of other open topics and was easily distracted. Several things helped them a lot: music, concrete results that link logically to the previous step, analogies, and visual explanations. They also wanted every prompt observed, so that their recurring problems would surface as patterns and the tutor would adapt to them. The public version keeps that idea and drops everything that was specific to one person.

## Goals

- Learners start a time-boxed block with `/learn <topic> [minutes]`. Outside a block the mod does nothing.
- Every prompt in a block is logged locally. Logging adds no noticeable latency and calls no model.
- The tutor (the session's model) gets the learner's current profile with every turn and records a structured observation after every answer.
- Stray thoughts go to a parking lot with `park: …`. They never reach the tutor.
- A cockpit pane next to the chat and a status line show the block live.
- When a block ends, an independent agent analyses the log, cross-checks the tutor's observations against the learner's own words, updates the profile and writes a short report.
- At the next prompt the tutor asks three recall questions and writes one "start here next time" line.
- The mod works out of the box after `/plugin install`. Configuration is optional.

## Non-goals

- Grading or scoring the learner.
- Course content. The mod shapes *how* the tutor teaches, not *what* it teaches.
- Classifying every prompt with a second model in the background. This is a possible later stage if tutor observations prove biased.
- Sync, accounts or any server.
- Supporting Claude surfaces other than Claude Code.

## Anti-goals (failure even if it technically works)

- Anything that pulls the learner out of the tunnel: latency on submit, pop-ups or questions from the mod during a block, long walls of text.
- A background process per prompt. Many users run several sessions, and memory is limited.
- Learner data leaving the machine, beyond the normal model use of the session and the analysis agent.
- Secrets in the log.

## Constraints

- Public repository under the GitHub account TheMeinerLP, MIT license, installable with `/plugin install learning-tunnel --marketplace TheMeinerLP/learning-tunnel`. The repository carries `.claude-plugin/marketplace.json`.
- Conventional Commits and Release Please for versions and the changelog.
- English is the default. German is the second language, picked from configuration or detected (see Decisions).
- Privacy statement at the top of the README: what is stored, where, and that nothing is sent anywhere except through the session's own model use.
- Tests follow F.I.R.S.T.: simulated clock and filesystem, no real waiting, fresh state per test. CI runs `claude plugin validate`, `tsc` and `claude plugin test`.
- The pane opens unasked only in terminals at least about 144 columns wide. Otherwise `/learn` opens it.

## Approaches

### How each prompt is observed

| | Per prompt | Analysis | Verdict |
|---|---|---|---|
| **A (chosen)** | A hook logs the prompt and hands the tutor the profile; the tutor records one observation per answer | an agent at block end cross-checks the tutor's observations against the learner's original prompts | no latency, no per-prompt cost; tutor bias is caught by the cross-check |
| B | as A, plus a small model rates every prompt in the background | two views | more objective, but one process per prompt and a one-turn delay. Kept as a later option |
| C | nothing | transcript only, at the end | does not observe per prompt. Rejected |

### How the generic version is built

| | Shape | Verdict |
|---|---|---|
| **A (chosen)** | **One mod**, the existing personal one made generic. Settings for storage location, language and analysis model. Teaching rules live in an editable `rules.md`, which defaults are written to on first start. | one install; customising is editing a text file; keeps the tested core |
| B | mod for the mechanics plus a skill for the pedagogy | teaching styles are swappable, but there are two parts, and whether a skill loads is the model's call, which makes it unreliable inside the tunnel |
| C | a standalone MCP server | rejected: the pane, the status line and dropping `park:` prompts exist only for mods |

## Decisions

### Names

- Plugin and repository: `learning-tunnel`.
- Command: `/learn`.
- Tools: `learn_observe` and `learn_progress`.

### 1. Commands

- `/learn <topic> [minutes]` starts a block. The default length comes from configuration, otherwise 45 minutes.
- `/learn` alone shows the running block's status and opens the pane.
- `/learn stop` ends the block now.
- There is at most one block per session. A second `/learn <topic>` while a block runs shows the running block instead of starting a new one.
- The reply to the start command is a short start ritual:
  1. "Put on your music. Clear your head: send everything on your mind as `park: …` lines."
  2. "Then the goal of this block in one sentence."
- **First block ever** (the profile is empty): the ritual adds one more line: "In one or two lines, what do you already know well? (Your tutor will draw analogies from it.)" No extra tool is needed for this. The answer is logged like any prompt, and the analysis agent moves it into the profile's "About me" section.

### 2. Every prompt (`prompt.submit`, only inside a block, never for commands)

- **The prompt is `park:` only.** This means every non-empty line starts with `park:`, case-insensitive.
  - The prompt is dropped.
  - Each line is appended to `parking.md` with time and topic.
  - A toast says "parked" and the pane updates.
- **Any other prompt** is appended as one JSONL line to `logs/<YYYY-MM-DD> <topic-slug>.jsonl` and passed on unchanged. The line holds:
  - type, time, topic, blockId, stage
  - text
  - length
  - seconds since the previous prompt
- **Secrets.** Text that matches secret patterns (private-key headers, common token prefixes, `password=`, long token-like strings) is logged as `[filtered]`. The same filter applies to the parking lot and to observation fields.
- **The block's end has passed.** The block ends now (timer lost on reload, or a resumed session), and the exit ritual is attached to this prompt.
- **An exit ritual is pending.** A hidden context entry tells the tutor to ask three recall questions about this block's concepts, end with one "start here next time" line, and introduce no new concepts.

### 3. Profile to the tutor (`prompt.compose`, only inside a block)

One session-scoped system-prompt section is added. It contains:

- The block header: topic, end time, stage.
- The summary block of `profile.md` and of `topics/<slug>.md`. A summary block is the text between `<!-- summary:start -->` and `<!-- summary:end -->`, at most about 15 lines each.
- The content of `rules.md`. Its default rules:
  - one task per message, short
  - mention no unrelated projects
  - every new explanation gets an analogy from the learner's world (from "About me") and its link to the previous concept, and says where the analogy breaks
  - show a small diagram when structure matters
  - every step ends in something concrete the learner can run or see
  - the learner types, the tutor reviews; the tutor does not do the work for them
  - compiler and runtime errors are teaching moments: read them together
- The fixed observation duty:
  - call `learn_observe` after every answer
  - call `learn_progress` when the stage changes or a new concept appears, naming what it builds on

Files are read once at block start and again after each analysis, not on every turn.

### 4. Tools for the tutor (registered with `$.tool.register`, served with `tool.call` hooks)

**`learn_observe`** appends `{type:"observation", …}` to the block's log. Fields:

- `category`, one of: `understood`, `misconception`, `compiler-error`, `analogy-landed`, `analogy-missed`, `visual-helped`, `why-question`, `drifted`, `frustrated`, `flow`
- `concept`
- `evidence`: a quote from the learner, at most 200 characters
- `note`, optional

**`learn_progress`** sets the stage and/or the block goal, and/or appends `{concept, builds_on}` to the concept chain. It also logs `{type:"progress", …}`.

Both tools refuse when no block is running.

### 5. Cockpit

The pane "Tunnel" shows:

- goal
- minutes left
- stage
- the concept chain (`a → b → c`)
- the parking count and its last three entries
- after the end, "Block ended" and the analysis summary once it arrives

The status line reads `<topic> · <n> min left`. It refreshes every 30 seconds and is cleared when no block runs.

### 6. Block end (timer, `/learn stop`, or detected at the next prompt)

1. A toast says "Block ended". The status line is cleared and the exit ritual is marked pending.
2. The analysis agent starts right away, even if nobody is at the keyboard. It runs on the configured model, by default the cheapest one (`haiku`). Its brief:
   - Read this block's log lines, `profile.md` and `topics/<slug>.md`, and the topic's last three reports if any (section 11).
   - Cross-check every tutor observation against the learner prompt it quotes, and say explicitly where an observation looks wrong or biased.
   - Name patterns that recur across blocks, and what works.
   - Update `profile.md`: summary, About me, What works, Recurring problems.
   - Update `topics/<slug>.md`: summary, concept chain, open misconceptions with a next-check date. Create the file if it is missing.
   - Write `reports/<YYYY-MM-DD>-<HHMM> <topic-slug>.md` (block start time).
   - Write only these three files. Re-read a file before writing it. Store no secrets.
   - Write in the learner's language. Answer with a summary of at most five lines.
3. When the agent's `turn.complete` arrives, a toast says "Analysis ready" and the summary goes to the pane.
4. The tutor's exit ritual waits for the learner's next prompt. No tokens are spent on an empty session.

### 7. Storage

The storage directory comes from the `storageDir` setting. Its default is `~/.learning-tunnel/` (see section 11). The directory holds:

```
profile.md                  how this learner learns (all topics)
topics/<slug>.md            per-topic concept chain and misconceptions
rules.md                    teaching rules, defaults written on first start, user-editable
parking.md                  parked thoughts, append-only
logs/<date> <slug>.jsonl    raw prompts, observations, progress (append-only)
reports/<date>-<HHMM> <slug>.md  one report per block (start time, so two blocks a day do not collide)
```

How the files work:

- All Markdown files carry YAML frontmatter, so pointing `storageDir` into an Obsidian vault works without anything else.
- Default files are created only when they are missing. Existing files are never overwritten by the mod.
- Block state (ids, times, stage, chain, counters, pending ritual, agent id) lives in the mod's cross-session store, keyed by session. It survives `--resume`. If the end time passed while the session was closed, the block ends at the next prompt.
- Logs and the parking lot are append-only, with a version-checked write and a retry. Only the analysis agent rewrites the profile, topic and report files.

### 8. Settings (plugin `userConfig`, all optional)

| Setting | Default | Purpose |
|---|---|---|
| `storageDir` | per-user default (section 7) | where all files live |
| `language` | `auto` | `auto`, `en` or `de`. `auto` uses Claude Code's configured language if the mod API exposes it, otherwise English |
| `analysisModel` | `haiku` | model of the analysis agent |
| `blockMinutes` | `45` | default block length |

User-facing strings (command replies, toasts, the pane, the status line, the rules template, the agent brief) come from one string table per language.

### 9. Migration of the original personal setup

The original learner keeps their data in an Obsidian vault. They set `storageDir` to that folder. Their seeded files are renamed to the new names (`Lernmuster.md` → `profile.md`, `Themen/` → `topics/`, `Parkplatz.md` → `parking.md`). The summary markers are renamed to `summary:start` and `summary:end`. Nothing has been logged yet, so no data is lost.

### 10. Repository layout and release

```
.claude-plugin/plugin.json       name, version, description, author, license, userConfig, types
.claude-plugin/marketplace.json  single-plugin marketplace
hooks/hooks.json, hooks/*.ts(x)  the module
types/index.d.ts                 state contract
tests/*.test.tsx
README.md                        what it is, install, privacy, usage, settings, customising rules.md
LICENSE                          MIT
CHANGELOG.md                     Release Please
.github/workflows/               CI (validate, tsc, test), Release Please, PR title lint
```

The public GitHub repository is created and pushed only after the owner confirms. Before the first push, every file is scanned for keys, internal URLs and personal data.

### 11. Settled after the builder check (designer's calls, for the owner to review)

1. **Concurrent analyses.** Before the mod spawns an analysis, it takes a lock file, `storageDir/.analysis.lock`. The file holds the session id and the start time, and a lock older than 15 minutes counts as stale. If the lock is held, the analysis is queued in the store and started at that session's next prompt or block start. If `$.agent.spawn` can restrict tools or paths, the agent gets only read access plus write access to its three files. If not, the brief is the only limit, and the README says so.
2. **`language: auto`.** Claude Code's language setting is used if the mod API exposes it. Otherwise the system locale is used (`LC_ALL`, `LC_MESSAGES` or `LANG`; `de*` → German). Otherwise English. The analysis agent always writes in the language of the learner's prompts.
3. **`park:` after the end.** An ended block stays in the store until the exit ritual is done. During that time `park:` still goes to the parking lot and does **not** use up the ritual. Without any block record, `park:` is an ordinary prompt.
4. **Session closed during the analysis.** The agent id and the analysis status (`pending`, `done` or `failed`) are stored with the block. A block can be ended with its status still `pending` and no report file. The mod spawns its analysis again at the next block start or the next prompt **in the same session** (v1.0; resuming from any session is a v1.1 candidate), under the lock from point 1. If the block's report already exists, the analysis counts as done.
5. **Reading earlier reports.** The agent reads only the **last three** reports of the topic and the summary blocks. The README names this, together with the rough cost of one analysis per block.
6. **Default storage.** The default is always `~/.learning-tunnel/` and never the plugin's data directory. Uninstalling the mod never deletes learner data. The README says how to delete it.

## Left to the builder

- Module file split, the pane's layout, the exact wording of the tutor and agent prompts and of both string tables.
- The secret patterns. They must be coarse enough to catch common keys and must not filter ordinary prose.
- Whether a missing observation is flagged in the cockpit.
- An optional end-of-block sound, if a small free asset is available.
- The CI details, including how `claude` is installed in CI.
