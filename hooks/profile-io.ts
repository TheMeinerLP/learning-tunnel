import type { EngineInterface } from 'claude-code';

import type { ReviewFile } from '../types';
import type { CompareOutcome } from './profile-text';
import { radarSvg } from './radar';
import { barsOf, buildCard, parseCard, parseLogLines, topDifferences, type LogEntry, type ProfileCard } from './profile';
import { parseReviews } from './reviews';
import { expandHome, type Settings } from './settings';
import { storageFile } from './storage';

const BARS = { plugin: 'learning-tunnel', key: 'bars' } as const;

/** Every block log and every reviews file of the storage directory. A folder that is missing is empty. */
async function readInputs(
  $: EngineInterface,
  storageDir: string,
): Promise<{ entries: LogEntry[]; reviews: ReviewFile[] }> {
  const entries: LogEntry[] = [];
  const logs = await $.fs.list(`${storageDir}/logs`).catch(() => []);
  for (const file of logs) {
    if (file.kind !== 'file' || !file.name.endsWith('.jsonl')) continue;
    const text = await $.fs.read(`${storageDir}/logs/${file.name}`).catch(() => '');
    entries.push(...parseLogLines(text));
  }
  const reviews: ReviewFile[] = [];
  const topics = await $.fs.list(`${storageDir}/topics`).catch(() => []);
  for (const file of topics) {
    if (file.kind !== 'file' || !file.name.endsWith('.reviews.json')) continue;
    const parsed = parseReviews(await $.fs.read(`${storageDir}/topics/${file.name}`).catch(() => null));
    if (parsed !== 'invalid') reviews.push(parsed);
  }
  return { entries, reviews };
}

/** The card of the learner now, computed from the logs and reviews of the storage directory. Nothing is written. */
export async function computeCard($: EngineInterface, settings: Settings): Promise<ProfileCard> {
  const { entries, reviews } = await readInputs($, settings.storageDir);
  return buildCard(entries, reviews, settings.profileName, await $.clock.now());
}

/**
 * Computes the profile card and writes `profile-card.json` and `profile-card.svg` in the storage directory,
 * both replaced on every call. The cockpit bars are set from the same card.
 */
export async function writeCard($: EngineInterface, settings: Settings): Promise<ProfileCard> {
  const card = await computeCard($, settings);
  await $.fs.write(storageFile.card(settings.storageDir), `${JSON.stringify(card, null, 2)}\n`);
  await $.fs.write(storageFile.cardSvg(settings.storageDir), radarSvg([card], settings.language));
  await $.state.set(BARS, barsOf(card.axes));
  return card;
}

/** A path as the learner typed it: `~` is the home folder, a relative path is taken from the storage folder. */
export function resolveCardPath(path: string, storageDir: string, home: string | undefined): string {
  const expanded = expandHome(path, home);
  return expanded.startsWith('/') ? expanded : `${storageDir}/${expanded}`;
}

/**
 * `/learn compare <path>`: reads the other card and refuses it when it cannot be read, is not a profile card,
 * or has another schema or formula version. Otherwise writes the overlay `profile-compare.svg` with this
 * learner's card (recomputed, and written as in `/learn profile`) and returns the largest differences.
 */
export async function compareCards(
  $: EngineInterface,
  settings: Settings,
  path: string,
  home: string | undefined,
): Promise<CompareOutcome> {
  const resolved = resolveCardPath(path, settings.storageDir, home);
  let text: string;
  try {
    text = await $.fs.read(resolved);
  } catch {
    return { ok: false, refusal: { reason: 'unreadable', path } };
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, refusal: { reason: 'notCard', path } };
  }
  const check = parseCard(value);
  if (!check.ok) return { ok: false, refusal: { reason: check.reason, path, found: check.found } };

  const mine = await writeCard($, settings);
  const svgPath = storageFile.compareSvg(settings.storageDir);
  await $.fs.write(svgPath, radarSvg([mine, check.card], settings.language));
  return {
    ok: true,
    mine,
    theirs: check.card,
    differences: topDifferences(mine.axes, check.card.axes),
    svgPath,
  };
}
