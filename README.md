# learning-tunnel

[![CI](https://github.com/TheMeinerLP/learning-tunnel/actions/workflows/ci.yml/badge.svg)](https://github.com/TheMeinerLP/learning-tunnel/actions/workflows/ci.yml)

A Claude Code mod for focused learning. You start a time-boxed block on one topic
with `/learn <topic> [minutes] [type]`. For the length of the block the tutor (the
session's model) teaches with the rules for that kind of learning, observes how you
answer, and keeps a parking lot for stray thoughts. When the block ends, a separate
analysis agent cross-checks those observations against your own words and updates your
learner profile. Outside a block the mod does nothing.

## Privacy

- **Local storage.** Everything is written to a folder on your machine (`storageDir`,
  default `~/.learning-tunnel/`). Nothing is sent to a server operated by this project.
- **Only block prompts are logged.** Prompts are recorded only while a learning block
  runs. Commands are never logged, and prompts outside a block are not touched.
- **Secret filter.** Text that looks like a key, token or password is logged as
  `[filtered]`. The filter is pattern based and best effort. Do not rely on it for
  secrets you would not want on disk.
- **Where data goes.** Your prompts reach the model the session already uses. The
  block analysis runs as an agent on the `analysisModel` setting (default `haiku`) and
  reads the block's log and the learner files. Nothing else leaves the machine.
- **Deleting data.** Delete the storage folder. Uninstalling the mod does not delete it.

## Install

```
/plugin install learning-tunnel --marketplace TheMeinerLP/learning-tunnel
```

No configuration is required. Settings are optional (see below).

## Usage

```
/learn rust 45                 start a 45-minute block on "rust"
/learn japanese 30 language    start a 30-minute block with the learning type "language"
/learn rust type:code          sets the type; also works for custom types
/learn                         show the running block and open the pane
/learn stop                    end the block now
/learn profile                 write the profile card and open the pane with its bars
/learn compare <path>          compare your profile card with another learner's card
```

`profile` and `compare` as the first word are reserved, so a topic cannot start with
those words.

The minutes may stand anywhere after the topic. The type is optional: a preset word
(`code`, `concept`, `language`, `method`, `math`) as the last word, or `type:<slug>`
anywhere. Every other word belongs to the topic. Without a type, the start reply asks
for one in a single line, the first time only.

**Start ritual.** The reply to `/learn` asks you to put on your music, clear your head,
and send everything on your mind as `park: …` lines. Then it asks for the goal of the
block in one sentence.

**Parking lot.** A prompt in which every non-empty line starts with `park:` (any case) is
not sent to the tutor. Each line goes to `parking.md` with the time and topic. A toast
says "parked" and the pane updates.

**First block.** While your learner profile is empty, the start reply also asks what you
already know well. The tutor uses your answer to draw analogies.

**Pane and status line.** The pane "Tunnel" shows the goal, minutes left, stage, the
concept chain, and the last parked thoughts. The status line shows `<topic> · <n> min left`.

**Block end.** The block ends when its time is up, on `/learn stop`, or at your next
prompt if the session was closed in the meantime. A toast says "Block ended", and the
analysis starts in the background. When it is ready, a toast says "Analysis ready" and
the summary appears in the pane.

**Exit ritual.** Your next ordinary prompt after the end gets three recall questions
about the block's concepts and one "start here next time" line. A `park:` prompt in
between is parked and does not use up the ritual.

## Learning types

A learning type decides how the tutor teaches a topic. Each topic has one type, stored
as `learning_type:` in the frontmatter of `topics/<slug>.md`. The five presets come with
their own rules:

- `code`: you type, the tutor reviews; compiler and runtime errors are read together.
- `concept`: diagram first, then a counter-example; you explain it back in your own words.
- `language`: small portions, recall before re-reading, example sentences over word lists.
- `method`: one definition, applied to a real case from your work; the tutor challenges
  your decisions.
- `math`: a worked example first, then you solve one alone; mistakes are classified
  (sign, algebra, concept, notation).

Any other type is a custom slug: `type:<slug>` with a-z, 0-9 and `-`, at most 30
characters, for example `type:ddia`. Its topic rules start from a generic template, and
the tutor derives the rules with you and saves them in the topic's rules file.

## Topic rules

Each topic has a rules file, `topics/<slug>.rules.md`, next to the global `rules.md`.
It is seeded once from the type's template when the type is first set, and it is never
overwritten afterwards. Both files are sent to the tutor at block start: the global rules
for every subject, the topic rules for this topic. Edit either file to change the tutor.

## Review queue

Items you should still recall are kept per topic in `topics/<slug>.reviews.json`. The
tutor adds an item with `learn_review` (`add`, with a kind of `fact`, `term`, `vocab`,
`misconception` or `procedure`) and records each recall attempt (`result`, with
`recalled` true or false). A new item is due tomorrow. A recalled item moves up the
ladder of 1, 3, 7, 14, 30 and 60 days. A failed one goes back to 1 day. The mod alone
writes this file; the analysis only reads it.

At block start, up to 10 due items, oldest first, are put to the tutor's context. The
tutor asks them first, one at a time, before any new material. The pane shows
`Reviews due: n` for the topic and updates after each recall. Before each recall the
tutor asks how sure you are, from 1 to 5, and stores that confidence with the result.

## Learning profile

The profile describes how you learn, in eight axes. Each axis is a score from 0 to 100,
computed by a fixed formula in the mod, not by the model. The same logs give the same
scores, so two learners' cards can be compared. The profile measures behaviour, not
learning styles: it does not sort you into a type such as "visual learner" or VARK,
because the evidence for those labels is weak.

**Window.** The axes use your last 10 blocks by start time, across all topics. Rates per
hour use the summed actual minutes of those blocks. Reviews count when their date falls
between the day of the first block in the window and today.

| Axis | Measures | Formula (0 to 100, rounded) | Minimum `n` |
|---|---|---|---|
| Retention | recall of items in the review queue | recalled ÷ all review results × 100 | 5 review results |
| Focus | staying on the block | 100 × max(0, 1 − (drifted + parked) per hour ÷ 10) | 1 hour |
| Accuracy | understanding without mistakes | 100 × understood ÷ (understood + mistake + misconception) | 8 observations |
| Curiosity | asking why | min(100, why-questions per hour × 20) | 1 hour |
| Transfer | applying an idea to a new case | 100 × transfer-succeeded ÷ (succeeded + failed) | 3 attempts |
| Analogy response | how analogies land | 100 × analogy-landed ÷ (landed + missed) | 3 analogies |
| Persistence | recovering from frustration, finishing blocks | 50 × (share of frustrated moments followed by `understood` or `flow` in the same block) + 50 × (share of blocks not ended early) | 3 blocks |
| Calibration | whether your confidence matches your recall | 100 × (1 − mean of ((confidence − 1) ÷ 4 − recalled)²) over rated recalls | 5 rated recalls |

`n` is the sample size behind the score: results, observations, attempts or blocks. For
Focus and Curiosity it is hours. If an axis has fewer samples than its minimum, its
score is `–`, drawn as a gap in the chart. It is never 0. Persistence counts as fully
recovered when there is no frustration at all. Calibration uses only recalls that you
rated; a recall without a confidence is left out. Blocks logged before v1.2 have no
`parked` count and count as 0 for Focus.

**What a card contains.** `profile-card.json` holds the schema and version numbers, the
time it was made, the window (blocks and hours), the eight axes with score and `n`, the
same axes per learning type (the type's slug, such as `code`), the number of each mistake
kind as the tutor named it, and your name if you set `profileName`. `profile-card.svg` is
the radar chart of the same numbers.

**What a card does not contain.** No prompt text, no parked thoughts, no observation
quotes, no block goals and no topic names. A card is numbers and counts only.

The card is written after each analysis and by `/learn profile`. Writing it calls no model.

**Cockpit bars.** Below the block view, the pane shows one bar per axis, for example
`Retention ▇▇▇▇▇▇▇░░░ 72`. A `–` marks an axis without enough data. The bars come from
the last written card and refresh whenever a card is written.

**Comparing two cards.** `/learn compare <path>` reads another learner's
`profile-card.json`. A path starting with `~` is taken from your home folder; any other
relative path is taken from `storageDir`. The other card is checked first: it must be
readable, a learning profile card, and have the same `schemaVersion` and `formulaVersion`
as this mod writes (both 1). Otherwise the reply says why and nothing is drawn. If it
passes, the mod writes `profile-compare.svg` with your card and theirs in two colours
(blue and vermilion, which stay distinguishable for colour-blind readers), a legend with
both names, and both values in each axis label, for example `100 | 40`. The reply lists
the three axes with the largest differences. Axes with no score on one side are skipped.
Cards are compared by axis, so a card made in German compares with one made in English.

## Observation categories

The tutor records what it observes with `learn_observe`. The categories are subject
neutral:

`understood`, `misconception`, `mistake`, `recall-succeeded`, `recall-failed`,
`analogy-landed`, `analogy-missed`, `visual-helped`, `why-question`, `drifted`,
`frustrated`, `flow`, `transfer-succeeded`, `transfer-failed`.

A `mistake` can carry a `kind` of up to 40 characters that names it, for example `sign`,
`particle` or `compiler`. The old category `compiler-error` is still accepted and is
stored as `mistake` with `kind: "compiler"`.

**Language.** German is supported. The `language` setting decides: `en` or `de` is used
as given. With `auto` (the default), the mod uses Claude Code's language setting if it
has one, then the locale (`LC_ALL`, `LC_MESSAGES`, `LANG`, where `de*` means German),
and otherwise English. The analysis always writes in the language of your prompts.

## Settings

Set these in the plugin options. All are optional.

| Setting | Default | Purpose |
|---|---|---|
| `storageDir` | `~/.learning-tunnel` | Folder for all files (empty means the default) |
| `language` | `auto` | `auto`, `en` or `de` |
| `analysisModel` | `haiku` | Model of the block analysis agent |
| `blockMinutes` | `45` | Default block length when `/learn` gets no minutes (5 to 240) |
| `profileName` | empty | Name on the profile card and chart. Empty means none; the chart then says "Learner" |

## Storage layout

```
profile.md                          how you learn, across all topics
topics/<slug>.md                    learning type, concept chain and open misconceptions per topic
topics/<slug>.rules.md              teaching rules of one topic (editable, seeded once)
topics/<slug>.reviews.json          review queue of one topic (written by the mod only)
rules.md                            teaching rules for all topics (editable)
parking.md                          parked thoughts, append only
logs/<YYYY-MM-DD> <slug>.jsonl      prompts, observations and progress of blocks, append only
reports/<YYYY-MM-DD>-<HHMM> <slug>.md   one report per block, named by its start time
profile-card.json                   learning profile card: numbers and counts only (written)
profile-card.svg                    radar chart of the profile card (written)
profile-compare.svg                 overlay of your card and another card (written by /learn compare)
.analysis.lock                      present only while an analysis holds the lock
```

Default files are created only when they are missing. An existing file is never
overwritten. The Markdown files carry YAML frontmatter and summary blocks between
`<!-- summary:start -->` and `<!-- summary:end -->`.

## Customising rules.md

`rules.md` holds the teaching rules the tutor follows for every topic. It is written on
first start and read at the start of each block. Edit the list to change the tutor's
behaviour. Delete the file to get the defaults back at the next block start. The rules
of a single topic live in `topics/<slug>.rules.md` (see Learning types). A `rules.md`
that is still the unedited v1.0 default is replaced by the v1.1 default at the next start;
an edited one is left alone.

## Using an Obsidian vault

Point `storageDir` at a folder inside your vault. The Markdown files work as ordinary
notes, and the frontmatter is what Obsidian reads. The `.jsonl` logs are plain text and
show up in the vault too, so exclude `logs/` from search or sync if you prefer.

## Cost

Each block ends with one analysis run on `analysisModel` (default `haiku`). The agent
reads the block's log, the profile, the topic file, the review queue of the topic, and the
last three reports of the topic. Blocks cost nothing while they run, because logging calls no model.
The profile axes and the card are computed without a model, too.

## Not in v1.2

- Books and scripts as sources, exam dates and mock exams come in v1.3.
- Rendered formulas come later.
- Showing the radar chart inside the terminal is a possible later option.

## Limitations

- **Write scope of the analysis agent.** The agent is instructed to write only its three
  files (profile, topic, report). Claude Code's agent spawn API does not offer a tool or
  path restriction, so this limit is enforced only by the agent's instructions.
- **Resuming interrupted analyses.** An analysis that was interrupted is resumed only in
  the same session. Resuming from another session is a planned follow-up (v1.1 candidate).
- **Automatic pane.** The pane opens unasked only in terminals about 144 columns wide or
  wider. In narrower terminals, run `/learn` to open it.

## License

MIT. See [LICENSE](LICENSE).
