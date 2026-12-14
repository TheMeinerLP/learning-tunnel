# learning-tunnel

[![CI](https://github.com/TheMeinerLP/learning-tunnel/actions/workflows/ci.yml/badge.svg)](https://github.com/TheMeinerLP/learning-tunnel/actions/workflows/ci.yml)

A Claude Code mod for focused learning. You start a time-boxed block on one topic
with `/learn <topic> [minutes]`. For the length of the block the tutor (the session's
model) teaches with a fixed set of rules, observes how you answer, and keeps a parking
lot for stray thoughts. When the block ends, a separate analysis agent cross-checks those
observations against your own words and updates your learner profile. Outside a block
the mod does nothing.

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
/learn rust 45      start a 45-minute block on "rust"
/learn              show the running block and open the pane
/learn stop         end the block now
```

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

## Storage layout

```
profile.md                          how you learn, across all topics
topics/<slug>.md                    concept chain and open misconceptions per topic
rules.md                            teaching rules (editable)
parking.md                          parked thoughts, append only
logs/<YYYY-MM-DD> <slug>.jsonl      prompts, observations and progress of blocks, append only
reports/<YYYY-MM-DD>-<HHMM> <slug>.md   one report per block, named by its start time
.analysis.lock                      present only while an analysis holds the lock
```

Default files are created only when they are missing. An existing file is never
overwritten. The Markdown files carry YAML frontmatter and summary blocks between
`<!-- summary:start -->` and `<!-- summary:end -->`.

## Customising rules.md

`rules.md` holds the teaching rules the tutor follows. It is written on first start and
read at the start of each block. Edit the list to change the tutor's behaviour. Delete the
file to get the defaults back at the next block start.

## Using an Obsidian vault

Point `storageDir` at a folder inside your vault. The Markdown files work as ordinary
notes, and the frontmatter is what Obsidian reads. The `.jsonl` logs are plain text and
show up in the vault too, so exclude `logs/` from search or sync if you prefer.

## Cost

Each block ends with one analysis run on `analysisModel` (default `haiku`). The agent
reads the block's log, the profile, the topic file, and the last three reports of the
topic. Blocks cost nothing while they run, because logging calls no model.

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
