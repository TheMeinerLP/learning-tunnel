# learning-tunnel v1.1: learning types, per-topic rules and spaced review

Status: design (2026-12-14) · Builds on `2026-12-14-learning-tunnel-design.md` (v1.0) · Ships as `feat` → v1.1.0

## Intent

v1.0 already notices how a learner learns: the log, the tutor's observations and the analysis that maintains the profile. What it cannot do yet is adapt the teaching to the subject, because every topic gets the same programming-flavoured rules. The owner wants to learn more than code with the mod: concepts (Big Data), methods (MoSCoW, SOLID), natural languages (Japanese) and maths (university courses, exams).

v1.1 lays the foundation:

- every topic has a **learning type**, and the type decides how the tutor teaches
- rules can be set **per topic**
- observation categories are **subject-neutral**
- what should stick comes back over days through **spaced review**
- the profile records **what works per learning type**

Sources (books, scripts) and goals (exam dates) are v1.2. Mock exams and rendered formulas are v2. None of them is part of this design.

## Goals

- Five learning types: `code`, `concept`, `language`, `method`, `math`, each with its own default rules in English and German.
- Rules are layered. The global `rules.md` holds subject-neutral rules, and `topics/<slug>.rules.md` holds the type's rules for that topic. Both are editable and both are sent to the tutor.
- Subject-neutral categories, plus explicit recall results.
- A review queue per topic. Due items are put to the learner at block start, before any new material. Intervals grow on success and reset on failure.
- The analysis groups "What works" in the profile by learning type.

## Non-goals

- Ingesting books or PDFs, exam dates, mock exams, readiness scores, formula rendering. These are v1.2 and v2.
- A full SRS algorithm such as SM-2 or FSRS. A fixed ladder is enough for now.
- Audio or pronunciation.

## Anti-goals

- Making the learner fill in forms before a block. The type is asked once per topic, in one line.
- Breaking v1.0 installs. Existing files keep working, and edited files are never overwritten.

## Approaches

| | How the type is set | Verdict |
|---|---|---|
| **A (chosen)** | `/learn <topic> [minutes] [type]`. If the topic has no type yet and none is given, the start reply asks for it in one line. The tutor sets it with `learn_progress {type}`, which seeds the topic's rules file. | no form; one question the first time only; the type can also be given up front |
| B | the mod guesses the type from the topic name | wrong guesses would cost trust, and "rust" and "japanese" are easy but "category theory" or "ddia" are not |
| C | a separate `/learn type <x>` command | one more thing to remember; A covers it |

| | Where review items live | Verdict |
|---|---|---|
| **A (chosen)** | `topics/<slug>.reviews.json`, owned by the mod and written only through the `learn_review` tool, with version-checked writes | precise scheduling with no Markdown parsing; the analysis agent never touches it |
| B | a Markdown table in `topics/<slug>.md` | readable in Obsidian, but both the agent and the mod would write the same file, and the table would have to be parsed |

## Decisions

### 1. Learning types and rules

- The command becomes `/learn <topic> [minutes] [type]`. The type is optional, and the arguments may come in either order.
- The type is stored in the frontmatter of `topics/<slug>.md` (`learning_type: <type>`). When the type is set and the file is missing, the mod creates the file with frontmatter and empty summary markers. When the file exists, the mod adds or replaces only the `learning_type` line and leaves the body untouched.
- The topic rules file `topics/<slug>.rules.md` is created from the type's template when the type is first set. It is never overwritten after that.
- **Global `rules.md` default (v1.1):** only subject-neutral rules:
  - one task per message
  - no unrelated projects
  - every new idea gets an analogy from the learner's world and the link to the previous idea, and says where the analogy breaks
  - small diagram when structure matters
  - end each step with something concrete
  - the learner does the work and the tutor reviews
  - start with due reviews
- **Migration:** an existing `rules.md` whose content equals the v1.0 default in either language, byte for byte, is replaced by the v1.1 default. An edited file is left alone.
- **Type templates.** Each template has three to six rules, in both languages:
  - `code`: the learner types and the tutor reviews; compiler and runtime errors are read together; every step ends in something that runs.
  - `concept`: diagram first; then a counter-example; the learner explains it back in their own words; connect it to a system the learner knows.
  - `language`: small portions (3–5 new items); recall before re-reading; example sentences over word lists; keep scripts apart (for example kana and kanji); add every new item to the review queue.
  - `method`: one short definition, then apply it to a real case from the learner's own work; the tutor challenges decisions ("why is this a Must?"); end with edge cases and when not to use the method.
  - `math`: a worked example first, then the learner solves one alone; classify each mistake (`sign`, `algebra`, `concept`, `notation`, …); ask for the reasoning, not only the result; formulas in plain Unicode or simple ASCII.
- The block context sends the tutor:
  - global `rules.md`
  - `topics/<slug>.rules.md`, if it exists
  - the summaries of profile and topic
  - the type, if it is known
  - an instruction for when the type is unknown: ask the learner once, then call `learn_progress {type}`

### 2. Categories

- New list: `understood`, `misconception`, `mistake`, `recall-succeeded`, `recall-failed`, `analogy-landed`, `analogy-missed`, `visual-helped`, `why-question`, `drifted`, `frustrated`, `flow`.
- `learn_observe` gets an optional `kind` (free text, up to 40 characters) that names the mistake, for example `compiler`, `sign`, `particle`.
- The old value `compiler-error` is still accepted and stored as `mistake` with `kind: "compiler"`.

### 3. Review queue

- New tool `learn_review` with two actions:
  - `{action: "add", item, kind}` adds an item. `kind` is one of `fact`, `term`, `vocab`, `misconception`, `procedure`. The item is due tomorrow.
  - `{action: "result", item, recalled: boolean}` records a recall. On success the interval moves one step up the ladder: **1 → 3 → 7 → 14 → 30 → 60 days**. On failure it goes back to 1 day. Matching is on the trimmed item text, case-insensitive.
- File `topics/<slug>.reviews.json` holds `{ "items": [{ "item", "kind", "intervalDays", "due": "YYYY-MM-DD", "history": [{ "date", "recalled" }] }] }`. Writes are version-checked with a retry, like the parking lot.
- At block start the mod puts the due items (`due <= today`, at most 10, oldest first) into the block context. The instruction is to ask these first, one at a time, and to record each with `learn_review result`.
- The cockpit shows `Reviews due: n`.
- The analysis brief asks the agent to name review items that keep failing. It does not edit the reviews file.

### 4. Per-type patterns in the profile

- The analysis brief tells the agent to group "What works" and "Recurring problems" in `profile.md` by learning type: one subsection per type that has had blocks. The learner-wide summary stays first.

## Left to the builder

- Exact wording of the templates in both languages. It must keep the intent above.
- Parsing the free-order `/learn` arguments: the number is minutes, a known type word is the type, the rest is the topic.
- How the due list and the review count look in the cockpit.
