import type { EngineInterface } from 'claude-code';

import type { Lang, ReviewFile, ReviewItem } from '../types';
import { strings, type Strings } from './i18n';
import { dayOf } from './model';
import { updateText } from './storage';

/** Days until the next review, by how many recalls in a row the item has had. */
export const LADDER: readonly number[] = [1, 3, 7, 14, 30, 60];
/** At most this many due items go into a block's context. */
export const DUE_MAX = 10;
export const REVIEW_KINDS = ['fact', 'term', 'vocab', 'misconception', 'procedure'] as const;

/** The interval after a review: one step up the ladder on recall, back to the first step on failure. */
export function nextInterval(current: number, recalled: boolean): number {
  if (!recalled) return LADDER[0] ?? 1;
  const index = LADDER.indexOf(current);
  if (index === -1) return LADDER.find((step) => step > current) ?? LADDER.at(-1) ?? 1;
  return LADDER[Math.min(index + 1, LADDER.length - 1)] ?? 1;
}

/** `day` (`YYYY-MM-DD`) plus `days`, in local time. */
export function addDays(day: string, days: number): string {
  const [year = 1970, month = 1, date = 1] = day.split('-').map(Number);
  return dayOf(new Date(year, month - 1, date + days).getTime());
}

/** Items due on or before `today`, oldest due date first, at most `max`. */
export function dueItems(file: ReviewFile, today: string, max: number = DUE_MAX): ReviewItem[] {
  return file.items
    .filter((entry) => entry.due <= today)
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0))
    .slice(0, max);
}

/** The due part of the block context: a heading and one line per item. Empty if nothing is due. */
export function dueSection(t: Strings, items: readonly ReviewItem[]): string {
  if (items.length === 0) return '';
  return [t.reviewHeading, ...items.map((entry) => `- [${entry.kind}] ${entry.item}`)].join('\n');
}

const isReviewItem = (value: unknown): value is ReviewItem => {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return typeof entry.item === 'string' && typeof entry.due === 'string' && typeof entry.intervalDays === 'number';
};

/** The parsed reviews file, an empty one if there is no file, or `invalid` if the text is not a reviews file. */
export function parseReviews(text: string | null): ReviewFile | 'invalid' {
  if (text === null) return { items: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return 'invalid';
  }
  const items = (parsed as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return 'invalid';
  return { items: items.filter(isReviewItem) };
}

/** The result of a review call: the answer text and the new file, or the reason it was refused. */
export type ReviewReply = { answer: string; file: ReviewFile } | { refusal: string };

const sameItem = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Pure: adds an item due tomorrow, refused if the same text (case-insensitive) is already there. */
export function applyAdd(file: ReviewFile, item: string, kind: ReviewItem['kind'], today: string, lang: Lang): ReviewReply {
  const t = strings(lang);
  const text = item.trim();
  if (file.items.some((entry) => sameItem(entry.item, text))) return { refusal: t.reviewRefusal.duplicate(text) };
  const due = addDays(today, 1);
  const entry: ReviewItem = { item: text, kind, intervalDays: 1, due, history: [] };
  return { answer: t.reviewAdded(due), file: { items: [...file.items, entry] } };
}

/** Pure: records a recall for an item. Refused if the item is not in the queue. */
export function applyResult(
  file: ReviewFile,
  item: string,
  recalled: boolean,
  today: string,
  lang: Lang,
  confidence?: number,
): ReviewReply {
  const t = strings(lang);
  const text = item.trim();
  const current = file.items.find((entry) => sameItem(entry.item, text));
  if (current === undefined) return { refusal: t.reviewRefusal.unknownItem(text) };
  const intervalDays = nextInterval(current.intervalDays, recalled);
  const updated: ReviewItem = {
    ...current,
    intervalDays,
    due: addDays(today, intervalDays),
    history: [...current.history, { date: today, recalled, ...(confidence === undefined ? {} : { confidence }) }],
  };
  const items = file.items.map((entry) => (entry === current ? updated : entry));
  return { answer: t.reviewRecorded(updated.due), file: { items } };
}

/**
 * Applies a change to the reviews file of a topic. The write is version-checked (see updateText).
 * An invalid file is never overwritten: the call is refused and the file stays as it is.
 */
async function change(
  $: EngineInterface,
  path: string,
  lang: Lang,
  apply: (file: ReviewFile) => ReviewReply,
): Promise<ReviewReply> {
  let reply: ReviewReply = { refusal: strings(lang).reviewRefusal.invalidFile };
  await updateText($, path, (current) => {
    const parsed = parseReviews(current);
    if (parsed === 'invalid') {
      reply = { refusal: strings(lang).reviewRefusal.invalidFile };
      return null;
    }
    reply = apply(parsed);
    return 'file' in reply ? `${JSON.stringify(reply.file, null, 2)}\n` : null;
  });
  return reply;
}

/** Adds an item to the reviews file of a topic. */
export function addReview(
  $: EngineInterface,
  path: string,
  lang: Lang,
  item: string,
  kind: ReviewItem['kind'],
  today: string,
): Promise<ReviewReply> {
  return change($, path, lang, (file) => applyAdd(file, item, kind, today, lang));
}

/** Records a recall for an item of the reviews file of a topic. */
export function recordReview(
  $: EngineInterface,
  path: string,
  lang: Lang,
  item: string,
  recalled: boolean,
  today: string,
  confidence?: number,
): Promise<ReviewReply> {
  return change($, path, lang, (file) => applyResult(file, item, recalled, today, lang, confidence));
}
