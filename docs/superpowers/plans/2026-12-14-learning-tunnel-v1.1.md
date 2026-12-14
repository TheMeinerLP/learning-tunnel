# learning-tunnel v1.1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Learning types with per-topic rules, subject-neutral categories, a spaced review queue, and per-type patterns in the profile.

**Architecture:** Extends the v1.0 module. Pure logic (argument parsing, templates, the review ladder, frontmatter edits) lives in `hooks/model.ts`, `hooks/i18n.ts` and a new `hooks/reviews.ts`. Engine calls stay in thin functions. Tests use the existing in-memory fixtures in `tests/fixtures.ts`.

**Tech Stack:** TypeScript/TSX on the Claude Code mod API, `claude plugin validate`/`test`.

**Spec:** `docs/superpowers/specs/2026-12-14-learning-tunnel-v1.1-design.md`. The v1.0 spec is `docs/superpowers/specs/2026-12-14-learning-tunnel-design.md`.

## Global Constraints

- Learning types, exactly: `code`, `concept`, `language`, `method`, `math`. The frontmatter key is `learning_type`.
- Files:
  - `topics/<slug>.rules.md`: seeded once, never overwritten
  - `topics/<slug>.reviews.json`: owned by the mod
- Review ladder in days: `[1, 3, 7, 14, 30, 60]`. Failure → 1. A new item is due tomorrow. At most 10 due items go into a block's context, oldest first.
- Categories: `understood`, `misconception`, `mistake`, `recall-succeeded`, `recall-failed`, `analogy-landed`, `analogy-missed`, `visual-helped`, `why-question`, `drifted`, `frustrated`, `flow`. The alias `compiler-error` is stored as `mistake` with `kind: "compiler"`. `kind` is at most 40 characters.
- Every user-facing or tutor-facing template exists in `en` and `de`. German uses proper umlauts.
- A v1.0 `rules.md` is replaced only if it equals a v1.0 default byte for byte.
- The tutor tools answer with **text** results (`{ result: 'ok' }`), never objects. Each tool test asserts `typeof answer.result === 'string'`.
- Tests follow F.I.R.S.T.: simulated clock, filesystem and store, no waiting, fresh state per test.
- Conventional Commits, one type per commit, no trailers. Git identity is already set.
- Verify after each task:
  - `claude plugin validate .`
  - `claude plugin test .`
  - `tsc -p scratch/tsconfig.json`, using the TypeScript binary `<scratch>/tsc/node_modules/.bin/tsc` or `npx -y -p typescript tsc`. Regenerate `scratch/tsconfig.json` from the header of the engine types if it is missing (see the v1.0 plan, Task 1).

## Review Focus

1. **Topic file written by the analysis agent without frontmatter.** Expected: the mod adds `learning_type` without losing the body. Test in Task 1.
2. **`/learn japanese language 30` and `/learn 30 japanese`.** Expected: both parse; the second leaves the type unknown. Test in Task 1.
3. **`learn_review result` for an item that does not exist.** Expected: it is refused with a clear text, and no item is created. Test in Task 2.
4. **The reviews file was edited by hand into invalid JSON.** Expected: the block still starts, no reviews are shown, and the tool refuses to write with a clear text instead of overwriting the file. Test in Task 2.
5. **A German user with an unedited v1.0 German `rules.md`.** Expected: it is migrated to the v1.1 German default. Test in Task 1.

---

### Task 1: Learning types, layered rules, migration

**Files:**
- Modify: `hooks/model.ts` (`Command`, `parseCommand`), `hooks/i18n.ts` (v1.1 global rules, the five type templates, the type question, block-context lines), `hooks/settings.ts` (migration in `seedStorage`), `hooks/block.ts` (context building), `hooks/tools.ts` + `hooks/register.tsx` (`learn_progress.type`), `hooks/storage.ts` (`topicRules`), `types/index.d.ts` (`LearningType`, `Block.learningType`)
- Test: `tests/types.test.tsx`

**Interfaces:**
- Produces:
  - `type LearningType = 'code'|'concept'|'language'|'method'|'math'`
  - `parseCommand(args: string, defaultMinutes: number): Command`, where start becomes `{ kind:'start'; topic; minutes; type: LearningType | null }`
  - `setTopicType($, storageDir, slug, type, lang): Promise<void>`: sets the frontmatter line and seeds `topics/<slug>.rules.md`
  - `readTopicType(markdown: string | null): LearningType | null`
  - `strings(lang).typeRules: Record<LearningType, string>`

Steps:

- [ ] **Step 1: Write the failing tests:**
  - `parses_topic_minutes_type_in_any_order`
  - `type_is_null_when_not_given`
  - `start_reply_asks_for_type_when_unknown`
  - `progress_type_writes_frontmatter_and_seeds_topic_rules`, which also asserts a text result
  - `frontmatter_added_without_losing_body`
  - `topic_rules_never_overwritten`
  - `context_contains_global_and_topic_rules`
  - `unedited_v10_rules_migrated_en`, `unedited_v10_rules_migrated_de`
  - `edited_rules_left_alone`
- [ ] **Step 2:** Run `claude plugin test .` and confirm the new tests fail.
- [ ] **Step 3:** Implement. Keep the exact v1.0 default `rules.md` texts (EN and DE) as constants for the byte-for-byte migration check.
- [ ] **Step 4:** Run validate, tsc and test. All must pass.
- [ ] **Step 5:** Commit `feat(types): add learning types with per-topic rules`.

### Task 2: Neutral categories and the review queue

**Files:**
- Create: `hooks/reviews.ts`
- Modify: `hooks/model.ts` (categories), `hooks/tools.ts`, `hooks/register.tsx` (register `learn_review`, adapt the `learn_observe` schema), `hooks/block.ts` (due items into the context at start), `hooks/model.ts`/`register.tsx` (cockpit line `Reviews due: n`), `hooks/storage.ts` (`reviews`), `hooks/i18n.ts` (review context lines, refusal texts)
- Test: `tests/reviews.test.tsx`

**Interfaces:**
- Produces:
  - `LADDER = [1,3,7,14,30,60]`
  - `nextInterval(current: number, recalled: boolean): number`
  - `dueItems(file: ReviewFile, today: string, max = 10): ReviewItem[]`
  - `addReview(...)` and `recordReview(...)` in `hooks/reviews.ts`
  - types `ReviewItem` and `ReviewFile` in `types/index.d.ts`

Steps:

- [ ] **Step 1: Write the failing tests:**
  - `ladder_steps_up_and_resets` (1→3→7→14→30→60→60, failure → 1)
  - `add_item_due_tomorrow`
  - `add_duplicate_item_is_refused_case_insensitive`
  - `result_updates_interval_due_and_history`
  - `result_for_unknown_item_is_refused`
  - `due_items_injected_into_block_context_oldest_first_max_10`
  - `invalid_reviews_json_does_not_break_block_and_is_not_overwritten`
  - `compiler_error_alias_stored_as_mistake_kind_compiler`
  - `kind_truncated_to_40`
  - `cockpit_shows_reviews_due`

  Every tool test also asserts that the result is text.
- [ ] **Step 2:** Run `claude plugin test .` and confirm the new tests fail.
- [ ] **Step 3:** Implement. Writes are version-checked with a retry, as `appendText` does. Dates are local `YYYY-MM-DD` from the injected clock.
- [ ] **Step 4:** Run validate, tsc and test. All must pass.
- [ ] **Step 5:** Commit `feat(review): add spaced review queue and neutral categories`.

### Task 3: Per-type patterns in the analysis, README

**Files:**
- Modify: `hooks/i18n.ts` (the `analysisBrief` in both languages: group "What works" and "Recurring problems" in the profile by learning type, keep the learner-wide summary first, name review items that keep failing, never edit `*.reviews.json`), `hooks/analysis.ts` (pass the type into the brief), `README.md`
- Test: `tests/analysis.test.tsx` (extend)

The README changes:
- learning types and the `/learn` syntax
- per-topic rules and the review queue
- the new categories
- a short "What v1.1 is not": books, exams and formulas come later

Steps:

- [ ] **Step 1: Write the failing tests:**
  - `brief_asks_for_per_type_sections`
  - `brief_names_learning_type`
  - `brief_forbids_editing_reviews_file`
- [ ] **Step 2:** Run `claude plugin test .` and confirm the new tests fail.
- [ ] **Step 3:** Implement and update the README.
- [ ] **Step 4:** Run validate, tsc and test. All must pass.
- [ ] **Step 5:** Commit `feat(analysis): record what works per learning type`, then commit the README changes as `docs(readme): document learning types and reviews`.
