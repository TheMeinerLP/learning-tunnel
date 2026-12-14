# learning-tunnel v1.2: fine-grained signals and a comparable learning profile

Status: design (2026-12-14) · Builds on v1.0 and v1.1 · Ships as `feat` → v1.2.0

## Intent

The owner wants the model to study every small detail of how a person learns, to learn their patterns precisely, and to show the result as a **profile**: a spider (radar) chart that two learners can compare. Comparison is **local**. Each learner exports a card and decides who sees it. There is no server.

## Goals

- Capture more signals per prompt and per recall, cheaply and without a model call.
- Compute **eight axes**, each scored 0–100, using **fixed formulas in code**. Scores must be reproducible and comparable between learners. The model observes; the code measures.
- Write a **profile card**, `profile-card.json` plus `profile-card.svg`, after every analysis and on demand.
- Compare two cards: `/learn compare <path>` writes an overlay chart and answers with the differences.
- Show the eight scores as compact bars in the cockpit.

## Non-goals

- A server, accounts, leaderboards or uploads.
- Learning-style labels such as VARK or "visual learner". The evidence does not support them; the profile measures behaviour, not type.
- Showing the chart inside the terminal (Kitty graphics). This is a possible later option.
- Sources, exam goals, mock exams. These move to **v1.3**.

## Anti-goals

- A score drawn from too little data. An axis without enough samples shows "not enough data" (`null`) and is drawn as a gap, never as 0.
- A card that leaks content. It holds numbers and counts only: no prompt text, no topic names unless the learner opts in.
- Pretending precision. Every score carries its sample size `n`.

## Approaches (chosen with the owner)

| | Display | Verdict |
|---|---|---|
| **A (chosen)** | An SVG card plus JSON in storage, bars in the cockpit, `/learn profile`, `/learn compare` | works in any browser, in Obsidian and on GitHub; easy to share |
| B | the chart as an image in the terminal | only in a few terminals, so it excludes many users |
| C | an ASCII radar | eight axes look crooked, and overlays are unreadable |

| | Who computes the scores | Verdict |
|---|---|---|
| **A (chosen)** | the mod, using fixed formulas over the log | reproducible and comparable between learners |
| B | the analysis model | varies from run to run, so cards cannot be compared |

## Decisions

### 1. Finer signals

- **Prompt lines** in the log gain these fields:
  - `questionMarks`: count of `?`
  - `hasCode`: fenced code or 4-space-indented lines
  - `isCorrection`: matches a correction pattern in EN/DE, for example `^(no|nein)[,!. ]`, `I meant`, `ich meinte`, `sorry`, `correction`, `korrigier`
  - `lang`: `de` or `en`, from a simple stop-word heuristic, `null` when unsure
  - `words`: word count
  - the existing `length` and `secondsSincePrevious` stay
- **New observation categories:** `transfer-succeeded` and `transfer-failed`, for applying an idea to a new case.
- **`learn_review result`** gains an optional `confidence` from 1 to 5. The tutor asks "How sure are you, 1–5?" before revealing whether an answer was right, and records it. Each review history entry stores it.
- **Block lines:** at block end the mod logs `{type:"block", blockId, topic, learningType, plannedMinutes, actualMinutes, endedEarly}`.

### 2. The eight axes

The window is the learner's **last 10 blocks** across all topics. Each axis can also be computed per learning type. Each axis needs its minimum `n`, otherwise it is `null`. A rate per hour uses the summed `actualMinutes` of the blocks in the window.

| Axis (`id`) | Formula (0–100, rounded) | Minimum n |
|---|---|---|
| Retention (`retention`) | recalled ÷ all review results × 100 | 5 results |
| Focus (`focus`) | 100 × max(0, 1 − (drifted + parked) per hour ÷ 10) | 1 hour |
| Accuracy (`accuracy`) | 100 × understood ÷ (understood + mistake + misconception) | 8 observations |
| Curiosity (`curiosity`) | min(100, why-questions per hour × 20) | 1 hour |
| Transfer (`transfer`) | 100 × transfer-succeeded ÷ (succeeded + failed) | 3 attempts |
| Analogy response (`analogy`) | 100 × analogy-landed ÷ (landed + missed) | 3 analogies |
| Persistence (`persistence`) | 50 × (share of `frustrated` observations followed in the same block by `understood` or `flow`) + 50 × (share of blocks not ended early) | 3 blocks |
| Calibration (`calibration`) | 100 × (1 − mean(((confidence − 1) ÷ 4 − recalled)²)), with recalled as 1 or 0 | 5 rated recalls |

`formulaVersion: 1` is stored in every card. A change to any formula raises it.

### 3. Profile card

`profile-card.json` holds:

```json
{
  "schema": "learning-tunnel/profile",
  "schemaVersion": 1,
  "formulaVersion": 1,
  "name": null,
  "generated": "2026-12-14T21:00:00Z",
  "window": { "blocks": 10, "hours": 6.5 },
  "axes": { "retention": { "score": 72, "n": 31 }, "...": "..." },
  "byType": { "code": { "axes": { "...": "..." } }, "language": { "axes": { "...": "..." } } },
  "mistakeKinds": { "compiler": 12, "sign": 3 }
}
```

- `name` comes from the new optional setting `profileName`, and is `null` by default.
- `byType` and `mistakeKinds` list types and kinds as names, but never topic names. `byType` keys are learning-type slugs. This is acceptable because types are generic. The README says so.
- **`profile-card.svg`** is an 8-axis radar. The axis labels are in the learner's language, a gap marks a `null` axis, and the `n` per axis is set in small type. The neutral palette reads on light and dark backgrounds. A title shows name or "Learner", date and window.
- The mod writes both files after each analysis is recorded (`turn.complete` of the analysis agent) and on `/learn profile`.

### 4. Commands

- **`/learn profile`** recomputes the scores and writes the card. It replies with the path of the SVG and a short table of axis, score and n. It opens the cockpit, which shows the bars.
- **`/learn compare <path-to-profile-card.json>`** reads the other card and refuses when the major `schemaVersion` or the `formulaVersion` differs. It writes `profile-compare.svg`, with both polygons in two colours and a legend. It replies with the three largest differences in one line each.

### 5. Cockpit

Eight lines in the form `Retention ▇▇▇▇▇▇▇░░░ 72`. A `null` score shows `–`. The block view stays above the bars.

### 6. Tutor and analysis

- The tutor context gains a rule: ask for confidence (1–5) before every recall, and log `transfer-*` whenever the learner applies an idea to a new case.
- The analysis brief gets the current axes and asks the agent to explain in `profile.md`, in words, what drives the weakest two axes. It must not change any number.

## Left to the builder

- The SVG geometry and styling, within the constraints above.
- The exact correction and language regexes.
- How to resolve `/learn compare` paths (`~` expansion, relative to storage).
