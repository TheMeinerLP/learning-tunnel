# learning-tunnel v1.2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finer signals, eight reproducible axes, a profile card (JSON + SVG radar), `/learn profile`, `/learn compare` and cockpit bars.

**Architecture:** Signal extraction and the axis formulas are pure functions in a new `hooks/profile.ts`, fed by the parsed JSONL logs and the reviews files. SVG rendering is a pure function in `hooks/radar.ts` that returns a string. Engine calls (reading logs, writing cards) sit in a thin `hooks/profile-io.ts`.

**Spec:** `docs/superpowers/specs/2026-12-14-learning-tunnel-v1.2-design.md`. Requires v1.1 to be merged first.

## Global Constraints

- Axis ids and order: `retention, focus, accuracy, curiosity, transfer, analogy, persistence, calibration`. Formulas and minimum `n` exactly as in spec §2. `formulaVersion: 1`, `schemaVersion: 1`, `schema: "learning-tunnel/profile"`.
- The window is the last 10 blocks by start time, across all topics. Rates use the summed `actualMinutes`.
- An axis below its minimum `n` is `null`. It is never 0.
- A card holds no prompt text and no topic names.
- The tool results stay text. Refusals use `deny`.
- Tests follow F.I.R.S.T. Formula tests use hand-built logs with exact expected scores. SVG tests check structure (8 axes, a polygon, the labels, a gap for `null`), not pixels.
- Conventional Commits, no trailers. Verify with `claude plugin validate .`, `claude plugin test .` and tsc after each task.

## Review Focus

1. **A learner with a single block.** Expected: most axes are `null`, the SVG still renders, and no division by zero happens. Test in Task 2.
2. **A log line that is malformed JSON, or a line from v1.0 without the new fields.** Expected: it is skipped or read with defaults, and nothing crashes. Test in Task 2.
3. **`/learn compare` with a card of another `formulaVersion`.** Expected: refused with a clear text. Test in Task 3.
4. **A card generated in German compared with one generated in English.** Expected: the comparison works, because the ids are language-neutral. Test in Task 3.
5. **Confidence missing on some recalls.** Expected: calibration uses only the rated ones, and its `n` counts only those. Test in Task 2.

---

### Task 1: Finer signals

**Files:** `hooks/prompts.ts`, `hooks/model.ts` (feature extraction, new categories), `hooks/tools.ts` + `hooks/register.tsx` (`learn_review.confidence`), `hooks/reviews.ts`, `hooks/block.ts` (block line at the end), `hooks/i18n.ts` (tutor rules for confidence and transfer)

**Test:** `tests/signals.test.tsx`

**Interfaces:**
- Produces `promptFeatures(text: string): { questionMarks: number; hasCode: boolean; isCorrection: boolean; lang: 'de'|'en'|null; words: number }`
- Produces the block line `{type:'block', blockId, topic, learningType, plannedMinutes, actualMinutes, endedEarly}`

Steps:

- [ ] **Step 1: Write the failing tests:**
  - `features_count_questions_and_words`
  - `detects_fenced_and_indented_code`
  - `detects_corrections_en_de`
  - `guesses_language_or_null`
  - `prompt_line_carries_features`
  - `review_result_stores_confidence`
  - `confidence_out_of_range_refused`
  - `block_line_logged_at_end_with_actual_minutes`
  - `transfer_categories_accepted`
  - `context_asks_for_confidence_before_recall`
- [ ] **Step 2:** Run `claude plugin test .` and confirm the new tests fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run validate, tsc and test. All must pass.
- [ ] **Step 5:** Commit `feat(signals): log finer prompt and recall signals`.

### Task 2: Axis engine and profile card

**Files:** `hooks/profile.ts` (pure), `hooks/radar.ts` (pure SVG), `hooks/profile-io.ts`, `hooks/analysis.ts` (write the card after an analysis is recorded), `.claude-plugin/plugin.json` (`profileName` userConfig), `hooks/settings.ts`

**Test:** `tests/profile.test.tsx`

**Interfaces:**
- Produces `computeAxes(entries: LogEntry[], reviews: ReviewFile[], window = 10): Axes`, where `Axes = Record<AxisId, { score: number | null; n: number }>`
- Produces `buildCard(...)` returning `ProfileCard`
- Produces `radarSvg(cards: ProfileCard[], lang): string`
- Produces `writeCard($, settings): Promise<ProfileCard>`

Steps:

- [ ] **Step 1: Write the failing tests:**
  - one exact-score test per axis, eight in all, for example `retention_is_recalled_share`
  - `axis_below_min_n_is_null`
  - `single_block_profile_renders`
  - `malformed_and_v10_lines_tolerated`
  - `calibration_uses_rated_recalls_only`
  - `window_takes_last_10_blocks`
  - `by_type_axes_present`
  - `card_contains_no_prompt_text_or_topics`
  - `svg_has_8_axes_polygon_and_gap_for_null`
  - `card_written_after_analysis`
- [ ] **Step 2:** Run `claude plugin test .` and confirm the new tests fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run validate, tsc and test. All must pass.
- [ ] **Step 5:** Commit `feat(profile): compute learning axes and write a radar profile card`.

### Task 3: Commands, comparison, cockpit, README

**Files:** `hooks/model.ts` (`parseCommand`: `profile`, `compare <path>`), `hooks/register.tsx`, `hooks/radar.ts` (overlay with legend), `hooks/i18n.ts`, the pane lines, `README.md`

**Test:** `tests/compare.test.tsx`

The README gets:
- a profile section with what each axis means and its formula
- the minimum data
- what a card contains and does not contain
- how to compare two cards

Steps:

- [ ] **Step 1: Write the failing tests:**
  - `profile_command_writes_card_and_replies_table`
  - `compare_writes_overlay_and_names_top3_differences`
  - `compare_refuses_other_formula_version`
  - `compare_works_across_languages`
  - `cockpit_shows_eight_bars_with_dash_for_null`
- [ ] **Step 2:** Run `claude plugin test .` and confirm the new tests fail.
- [ ] **Step 3:** Implement and update the README.
- [ ] **Step 4:** Run validate, tsc and test. All must pass.
- [ ] **Step 5:** Commit `feat(profile): add profile and compare commands with cockpit bars`, then commit the README as `docs(readme): document the learning profile`.
