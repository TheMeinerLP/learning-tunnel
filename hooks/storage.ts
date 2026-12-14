import type { EngineInterface } from 'claude-code';

import type { LearningType, Lang } from '../types';
import { templateOf, withLearningType } from './model';

/** Absolute paths inside the storage directory. */
export const storageFile = {
  profile: (dir: string): string => `${dir}/profile.md`,
  rules: (dir: string): string => `${dir}/rules.md`,
  topic: (dir: string, slug: string): string => `${dir}/topics/${slug}.md`,
  topicRules: (dir: string, slug: string): string => `${dir}/topics/${slug}.rules.md`,
  reviews: (dir: string, slug: string): string => `${dir}/topics/${slug}.reviews.json`,
  parking: (dir: string): string => `${dir}/parking.md`,
  log: (dir: string, day: string, slug: string): string => `${dir}/logs/${day} ${slug}.jsonl`,
  report: (dir: string, stamp: string, slug: string): string => `${dir}/reports/${stamp} ${slug}.md`,
  lock: (dir: string): string => `${dir}/.analysis.lock`,
  /** The learning profile card: the numbers as JSON, and the radar chart as SVG. */
  card: (dir: string): string => `${dir}/profile-card.json`,
  cardSvg: (dir: string): string => `${dir}/profile-card.svg`,
  /** The overlay of this learner's card and another card, written by `/learn compare`. */
  compareSvg: (dir: string): string => `${dir}/profile-compare.svg`,
};

/** Reads a file as text, or `null` if it does not exist. */
export async function readText($: EngineInterface, path: string): Promise<string | null> {
  if (!(await $.fs.exists(path))) return null;
  return $.fs.read(path);
}

const MAX_TRIES = 5;

/**
 * Rewrites a file through `change`, which gets the current text (or `null` if the file is missing)
 * and returns the new text, or `null` to leave the file alone. The write is version-checked;
 * on a version conflict the file is read and changed again.
 */
export async function updateText(
  $: EngineInterface,
  path: string,
  change: (current: string | null) => string | null,
): Promise<void> {
  for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
    const exists = await $.fs.exists(path);
    const version = exists ? (await $.fs.stat(path)).version : 0;
    const next = change(exists ? await $.fs.read(path) : null);
    if (next === null) return;
    if (version === undefined) {
      await $.fs.write(path, next);
      return;
    }
    const { isSet } = await $.fs.write(path, next, { ifVersion: version });
    if (isSet) return;
  }
  throw new Error(`${path}: writing gave up after ${MAX_TRIES} attempts.`);
}

/**
 * Sets the learning type of a topic: the frontmatter line in the topic file, and the topic's rules
 * file seeded from the type's template. An existing rules file is never overwritten.
 */
export async function setTopicType(
  $: EngineInterface,
  storageDir: string,
  slug: string,
  type: LearningType,
  lang: Lang,
): Promise<void> {
  await updateText($, storageFile.topic(storageDir, slug), (current) => withLearningType(current, type));
  await $.fs.write(storageFile.topicRules(storageDir, slug), templateOf(type, lang), { ifVersion: 0 });
}

/**
 * Appends text to a file. The file is read, extended and written only if it is
 * unchanged since the read (version-checked). On a version conflict it is read
 * again and written again.
 */
export async function appendText($: EngineInterface, path: string, addition: string): Promise<void> {
  for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
    const exists = await $.fs.exists(path);
    const version = exists ? (await $.fs.stat(path)).version : 0;
    const current = exists ? await $.fs.read(path) : '';
    const separator = current === '' || current.endsWith('\n') ? '' : '\n';
    const next = `${current}${separator}${addition}`;
    if (version === undefined) {
      await $.fs.write(path, next);
      return;
    }
    const { isSet } = await $.fs.write(path, next, { ifVersion: version });
    if (isSet) return;
  }
  throw new Error(`${path}: writing gave up after ${MAX_TRIES} attempts.`);
}
