import type { EngineInterface } from 'claude-code';

import type { ReviewFile } from '../types';
import { radarSvg } from './radar';
import { buildCard, parseLogLines, type LogEntry, type ProfileCard } from './profile';
import { parseReviews } from './reviews';
import type { Settings } from './settings';
import { storageFile } from './storage';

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

/**
 * Computes the profile card from the logs and reviews of the storage directory, and writes
 * `profile-card.json` and `profile-card.svg` there. Both files are replaced on every call.
 */
export async function writeCard($: EngineInterface, settings: Settings): Promise<ProfileCard> {
  const { entries, reviews } = await readInputs($, settings.storageDir);
  const card = buildCard(entries, reviews, settings.profileName, await $.clock.now());
  await $.fs.write(storageFile.card(settings.storageDir), `${JSON.stringify(card, null, 2)}\n`);
  await $.fs.write(storageFile.cardSvg(settings.storageDir), radarSvg([card], settings.language));
  return card;
}
