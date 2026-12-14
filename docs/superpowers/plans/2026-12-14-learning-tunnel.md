# learning-tunnel v1.0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the personal `lern-tunnel` mod into the public, generic `learning-tunnel` Claude Code mod described in the spec.

**Architecture:** One mod: a TypeScript hooks module plus a `$.state` contract. Pure logic (parsing, filtering, text building, i18n) lives in side-effect-free modules that are tested directly. Engine-facing code (`$.fs`, `$.store`, `$.clock`, `$.agent`, `$.ui`) sits in thin modules that are tested through `claude plugin test` with simulated clock, filesystem and store.

**Tech Stack:** TypeScript/TSX on the Claude Code mod API (`'claude-code'` types), `claude plugin validate`/`test`, `tsc`, GitHub Actions, Release Please.

**Spec:** `docs/superpowers/specs/2026-12-14-learning-tunnel-design.md` (read it first; section numbers below refer to it).

**Starting point:** `<personal prototype folder>` is a working personal version. It has 13 passing tests and German names: `model.ts`, `block.ts`, `prompts.ts`, `tools.ts`, `vault.ts`, `register.tsx`, `types/index.d.ts`, `tests/lern-tunnel.test.tsx`. Its env var `LERN_TUNNEL_VAULT` injects the base directory in tests. **Copy it in; do not edit the dev-mods folder.**

**Mod API docs:**
- `<plugin-authoring skill folder>/reference.md`
- types `…/plugin-authoring/types/claude-code.d.ts`: grep it, never read it whole
- examples `…/plugin-authoring/examples/`

`userConfig` values arrive as `options` in `register(on, options)`.

## Global Constraints

- The plugin name, repository and `$.state` namespace are `learning-tunnel`. The command is `/learn`. The tools are `learn_observe` and `learn_progress`, served as `mcp__learning-tunnel__<name>`.
- Code identifiers, comments, commits and docs are in English. User-facing strings come from the `en`/`de` string tables only.
- Default storage is `~/.learning-tunnel/`, never the plugin data directory. Existing files are never overwritten by the mod.
- File names in storage: `profile.md`, `topics/<slug>.md`, `rules.md`, `parking.md`, `logs/<YYYY-MM-DD> <slug>.jsonl`, `reports/<YYYY-MM-DD>-<HHMM> <slug>.md`, `.analysis.lock`.
- Summary markers are `<!-- summary:start -->` and `<!-- summary:end -->`.
- Observation categories: `understood`, `misconception`, `compiler-error`, `analogy-landed`, `analogy-missed`, `visual-helped`, `why-question`, `drifted`, `frustrated`, `flow`. Evidence is at most 200 characters. Filtered text is `[filtered]`.
- Settings: `storageDir`, `language` (`auto`|`en`|`de`, default `auto`), `analysisModel` (default `haiku`), `blockMinutes` (default `45`, clamped 5–240).
- Tests follow F.I.R.S.T.: simulated clock, filesystem and store, no real waiting, fresh state per test, nothing written outside temp or in-memory storage.
- Conventional Commits, one type per commit. Git identity `TheMeinerLP <github@themeinerlp.dev>`, already set in the repository. No AI attribution trailers.
- Heavy commands go through `heavy <cmd>` when they are full builds. `claude plugin test` and `tsc` are light and need no wrapper.

## Review Focus

1. **A learner writes in German but no language is configured and the locale is `C.UTF-8`.** Expected: English UI, while the analysis is still written in German (it follows the prompts' language). Test in Task 3.
2. **`storageDir` points to a folder that has the user's own `profile.md` with different content and no markers.** Expected: the file is not overwritten, the summary is empty, the block still runs. Test in Task 2.
3. **A block ends while the session is closed, the session is later resumed, and the report already exists.** Expected: no second analysis is spawned. Test in Task 4.
4. **Two sessions end blocks at the same minute.** Expected: one analysis runs, the other is queued and starts at that session's next prompt. A stale lock older than 15 minutes is taken over. Test in Task 4.
5. **A `park:` prompt arrives after the end while the ritual is pending.** Expected: it is parked and dropped, and the ritual stays pending for the next ordinary prompt. Test in Task 5.

---

### Task 1: Repository scaffold and English rename

**Files:**
- Create: `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `hooks/hooks.json`, `hooks/*.ts(x)` (copied), `types/index.d.ts`, `tests/learning-tunnel.test.tsx`, `LICENSE`, `.gitignore`
- Rename module `vault.ts` → `storage.ts`; the other module file names stay

**Interfaces:**
- Produces:
  - type `Block`, with English fields: `blockId, topic, slug, storageDir, goal, startedAt, endsAt, stage, chain: ChainItem[], parked, parkedLast, lastPromptAt, logPath, context, isEnded, pendingExitRitual, agentId, analysis: 'none'|'pending'|'done'|'failed', summary`
  - type `ChainItem = { concept: string; builds_on: string | null }`
  - type `TunnelView`
  - `PluginState['learning-tunnel'].view`
  - the functions of the old modules under English names (`recordObservation`, `recordProgress`, `parkEntries`, `logPrompt`, `storageFile`, `readText`, `appendText`, `summaryOf`, …)

Steps:

- [ ] **Step 1:** Copy the personal mod into the repository root and rename every German identifier, key, marker, file name, category and JSON field to the English names in Global Constraints. Use `"type":"prompt"|"observation"|"progress"` in the log lines. Store keys become `learning-tunnel:block:<sid>`.
- [ ] **Step 2:** Write `plugin.json`. It holds:
  - `name: "learning-tunnel"`, `version: "1.0.0"`, a one-line English description
  - `author: {"name":"TheMeinerLP"}`, `license: "MIT"`, `repository: "https://github.com/TheMeinerLP/learning-tunnel"`
  - `types: "./types/index.d.ts"`
  - a `userConfig` with the four settings from Global Constraints (look up the field schema in reference.md)

  Write `marketplace.json` as a single-plugin marketplace `learning-tunnel` with owner `TheMeinerLP`. Write `LICENSE` (MIT, 2026, TheMeinerLP).
- [ ] **Step 3:** Adapt the existing 13 tests to the new names. Inject the test storage directory through `options.storageDir` instead of the env var.
- [ ] **Step 4:** Run `claude plugin validate .`, `tsc` (setup in the header of the types file; keep the tsconfig at `scratch/tsconfig.json` and ignore it in git) and `claude plugin test .`. Expected: validation passes, `tsc` exits 0, 13 pass.
- [ ] **Step 5:** Commit `feat(mod): import learning tunnel mod under english names`.

### Task 2: Settings, default storage and seeded files

**Files:**
- Create: `hooks/settings.ts`, `hooks/templates.ts`
- Modify: `hooks/block.ts`, `hooks/register.tsx`, `hooks/model.ts` (`composeText`)
- Test: `tests/settings.test.tsx`

**Interfaces:**
- Produces:
  - `resolveSettings(options: Record<string, unknown>, env: { HOME?: string; LC_ALL?: string; LC_MESSAGES?: string; LANG?: string }, claudeLanguage: string | undefined): Settings`, where `Settings = { storageDir: string; language: 'en'|'de'; analysisModel: string; blockMinutes: number }`
  - `seedStorage($, settings): Promise<void>`
- Consumes: `storageFile`, `readText` from Task 1.

Steps:

- [ ] **Step 1: Write the failing tests:**
  - `defaults_to_home_learning_tunnel_dir`: `storageDir === '/home/u/.learning-tunnel'` for `HOME=/home/u` and no option
  - `expands_tilde_in_storage_dir`
  - `clamps_block_minutes` (`1000` → `240`, `1` → `5`)
  - `seeds_missing_files_only`: after `seedStorage`, `rules.md`, `profile.md` and `parking.md` exist with markers. A pre-existing `profile.md` with the content `"mine"` is unchanged
  - `rules_md_content_is_composed`: the text of `composeText` contains the content of `rules.md`
  - `profile_without_markers_gives_empty_summary_and_block_runs`
- [ ] **Step 2:** Run `claude plugin test .`. Expected: the new tests fail.
- [ ] **Step 3: Implementation:**
  - `resolveSettings` reads the options.
  - `seedStorage` writes the templates from `templates.ts` only for missing files. The texts come from Task 3's string table; until then, English constants are fine. The default `rules.md` content is the rule list in spec §3. `profile.md` gets the sections Summary, About me, What works, Recurring problems. `parking.md` gets a header.
  - At block start, `startBlock` calls `seedStorage`. It reads `rules.md`, the profile summary and the topic summary into `Block.context`.
- [ ] **Step 4:** Run `claude plugin test .`. Expected: all pass.
- [ ] **Step 5:** Commit `feat(config): add settings, default storage and seeded files`.

### Task 3: String tables, language detection and onboarding

**Files:**
- Create: `hooks/i18n.ts`
- Modify: every place that builds user-facing text (`model.ts`, `block.ts`, `prompts.ts`, `register.tsx`)
- Test: `tests/i18n.test.tsx`

**Interfaces:**
- Produces:
  - `type Strings` (one key per user-facing text: usage, startRitual, firstBlockLine, parkedToast, blockEndedToast, analysisReadyToast, analysisFailedToast, statusLine, pane labels, exitRitual, rulesTemplate, profileTemplate, analysisBrief)
  - `strings(lang: 'en'|'de'): Strings`
  - `detectLanguage(setting: string, claudeLanguage: string | undefined, env): 'en'|'de'`
- Consumes: `Settings` from Task 2.

Steps:

- [ ] **Step 1: Write the failing tests:**
  - `auto_uses_claude_language_when_given` (`'german'`/`'de'` → `de`)
  - `auto_falls_back_to_locale` (`LANG=de_DE.UTF-8` → `de`)
  - `auto_defaults_to_english` (`LANG=C.UTF-8` → `en`)
  - `explicit_setting_wins`
  - `both_tables_have_every_key` (the key sets are equal)
  - `first_block_adds_about_me_line` (an empty profile summary → the start reply contains `firstBlockLine`)
  - `analysis_brief_says_write_in_learner_language`
- [ ] **Step 2:** Run `claude plugin test .`. Expected: the new tests fail.
- [ ] **Step 3: Implementation:**
  - Find out whether the mod API exposes Claude Code's language setting (grep the types for `language`). If it does, pass it in; if not, pass `undefined`.
  - Move all texts into the tables. The German texts are taken over from the personal mod. The English texts are written fresh and must say the same.
- [ ] **Step 4:** Run `claude plugin test .`. Expected: all pass.
- [ ] **Step 5:** Commit `feat(i18n): add english and german strings with language detection`.

### Task 4: Robust analysis (lock, queue, retry, last three reports)

**Files:**
- Create: `hooks/analysis.ts`, which takes `finishBlock`'s spawn part and `recordAnalysis` out of `block.ts`
- Modify: `hooks/block.ts`, `hooks/register.tsx`
- Test: `tests/analysis.test.tsx`

**Interfaces:**
- Produces:
  - `requestAnalysis($, sid, block, settings): Promise<Block>`. It sets `analysis` to `'pending'`, takes the lock or queues, and spawns.
  - `resumePendingAnalyses($, sid, settings): Promise<void>`. Called at block start and on every prompt.
  - `recordAnalysis($, sid, agentId, answer): Promise<boolean>`
  - the constant `LOCK_STALE_MS = 15 * 60_000`
- Consumes: `strings().analysisBrief`, `Settings.analysisModel`, `storageFile`.

Steps:

- [ ] **Step 1: Write the failing tests:**
  - `spawns_with_configured_model`
  - `writes_and_releases_lock` (lock file with sid and time; removed when `turn.complete` arrives)
  - `queues_when_lock_held` (second session: no spawn, `analysis==='pending'`; spawns at its next prompt after the lock is released)
  - `takes_over_stale_lock` (lock older than 15 min)
  - `skips_when_report_exists` (resumed pending block whose report file exists → `analysis==='done'`, no spawn)
  - `marks_failed_on_deny`
  - `brief_lists_only_last_three_reports` (five reports of the topic → the brief names the three newest)
  - `restricts_agent_tools_if_supported`: grep `AgentSpawnInput` for tool or permission restrictions. If the API has none, drop this test and note it in the README task.
- [ ] **Step 2:** Run `claude plugin test .`. Expected: the new tests fail.
- [ ] **Step 3: Implementation:**
  - Lock file: `storageDir/.analysis.lock`, content JSON `{sid, at}`. Write it with `ifVersion`, or create-if-absent semantics.
  - At `turn.complete`, match by `agentId`, store the summary (5 lines, 600 chars), set `analysis='done'`, release the lock and show a toast.
- [ ] **Step 4:** Run `claude plugin test .`. Expected: all pass.
- [ ] **Step 5:** Commit `feat(analysis): serialise block analyses and resume interrupted ones`.

### Task 5: Prompt flow edge cases

**Files:**
- Modify: `hooks/register.tsx` (`prompt.submit`), `hooks/prompts.ts`
- Test: `tests/prompt-flow.test.tsx`

**Interfaces:**
- Consumes: `resumePendingAnalyses` (Task 4), `strings()` (Task 3).

Steps:

- [ ] **Step 1: Write the failing tests:**
  - `park_after_end_is_parked_and_keeps_ritual`
  - `first_ordinary_prompt_after_end_gets_exit_ritual_once`
  - `no_block_record_park_passes_through`
  - `commands_are_never_logged`
  - `end_detected_on_prompt_after_resume` (endsAt in the past → ended, analysis requested, ritual attached)
  - `tool_refuses_without_running_block` (both tools)
- [ ] **Step 2:** Run `claude plugin test .`. Expected: the tests that do not already pass fail.
- [ ] **Step 3:** Change the code until the expectations hold. Call `resumePendingAnalyses` at the top of `prompt.submit` inside a block. It must not delay the prompt, so start it with `void`.
- [ ] **Step 4:** Run `claude plugin test .`. Expected: all pass.
- [ ] **Step 5:** Commit `fix(prompt): keep exit ritual pending across parked prompts`, but only if behaviour changed. If it is tests only, use `test(prompt): cover prompt flow edge cases`.

### Task 6: README, CI and release tooling

**Files:**
- Create: `README.md`, `CHANGELOG.md` (empty header), `release-please-config.json`, `.release-please-manifest.json` (`{".":"1.0.0"}`), `.github/workflows/ci.yml`, `.github/workflows/release-please.yml`, `.github/workflows/pr-title.yml`, `.github/pull_request_template.md`
- Test: CI itself; locally `claude plugin validate .`

Steps:

- [ ] **Step 1:** Write `README.md` in this order:
  1. what it is
  2. **Privacy**: stored locally under `storageDir`, the prompts of learning blocks only, the secret filter, nothing sent anywhere except the session's own model use and the analysis agent, how to delete the data (remove the folder), uninstalling keeps the data
  3. Install: `/plugin install learning-tunnel --marketplace TheMeinerLP/learning-tunnel`
  4. Usage: `/learn`, `park:`, the pane, block end
  5. Settings table
  6. Customising `rules.md`
  7. Using it with an Obsidian vault
  8. Cost note: one analysis per block on `haiku`, last three reports
  9. Limitations (the agent's write scope is enforced only by its brief, if Task 4 found no restriction)
  10. License
- [ ] **Step 2:** Write `ci.yml`. On push and pull_request: set up Node LTS, install `@anthropic-ai/claude-code` and `typescript`, run `claude plugin validate .`, `tsc -p scratch/tsconfig.json` (generate the tsconfig in CI if it is not committed) and `claude plugin test .`. Pin actions by SHA.
- [ ] **Step 3:** Write `release-please.yml` with release-type `simple` and changelog sections feat/fix/perf/docs. Release Please also bumps `version` in `.claude-plugin/plugin.json` (use `extra-files` with a jsonpath). Write `pr-title.yml` as a Conventional Commits check.
- [ ] **Step 4:** Run `claude plugin validate .`. Expected: it passes, at most with warnings about a missing icon.
- [ ] **Step 5:** Commit `docs(readme): add readme with privacy section`, then `ci: add ci, release please and pr title lint`.

### Task 7 (main session, not a subagent): migrate the original learner and hand over

- [ ] Rename the seeded files in `<original learner vault folder>/`: `Lernmuster.md` → `profile.md`, `Themen/` → `topics/`, `Parkplatz.md` → `parking.md`. Rename the markers to `summary:start`/`summary:end`. Create `logs/` and `reports/`, then remove the empty `Log/` and `Berichte/`.
- [ ] Set `storageDir` for `learning-tunnel` to that folder in the user's settings (`pluginConfigs`).
- [ ] Load the mod with `claude --plugin-dir /mnt/projects/oss/themeinerlp/learning-tunnel` and run a 5-minute smoke block. In it: `/learn rust 5`, one `park:` line, one prompt, wait for the end, one prompt. Check the log, the parking lot, the report and the pane.
- [ ] Run a secret scan over the repository. Then ask the owner to confirm creating the **public** repository `TheMeinerLP/learning-tunnel` and pushing to it. Nothing is created before that answer.
