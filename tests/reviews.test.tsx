import { expect, test } from 'claude-code/testing';

import { dayOf, paneLines, viewOf } from '../hooks/model';
import { addDays, nextInterval } from '../hooks/reviews';
import type { Block } from '../types';
import {
  STORAGE,
  NOW,
  SESSION,
  arrange,
  composeSections,
  defaultFiles,
  learn,
  logLines,
  startSession,
  type Files,
} from './fixtures';

// F.I.R.S.T.: every test gets a fresh in-memory file system and store and a mocked clock
// (see fixtures.ts). Dates are derived from the injected clock, nothing waits for real time.
const OPTIONS = { storageDir: STORAGE };
const DAY = dayOf(NOW);
const REVIEWS = `${STORAGE}/topics/rust.reviews.json`;
const LOG = `${STORAGE}/logs/${DAY} rust.jsonl`;
const SECTION_ID = 'learning-tunnel:tunnel';

const addCall = (item: string, kind = 'fact') =>
  ({ tool: 'mcp__learning-tunnel__learn_review', action: 'add', item, kind }) as never;
const resultCall = (item: string, recalled: boolean) =>
  ({ tool: 'mcp__learning-tunnel__learn_review', action: 'result', item, recalled }) as never;

function reviewsOf(files: Files): { items: Record<string, unknown>[] } {
  return JSON.parse(files.get(REVIEWS)?.text ?? '{"items":[]}') as { items: Record<string, unknown>[] };
}

test('ladder_steps_up_and_resets', () => {
  const up: number[] = [];
  let interval = 1;
  for (let step = 0; step < 7; step++) {
    interval = nextInterval(interval, true);
    up.push(interval);
  }
  expect(up).toEqual([3, 7, 14, 30, 60, 60, 60]);
  expect(nextInterval(60, false)).toBe(1);
  expect(nextInterval(30, false)).toBe(1);
});

test('add_item_due_tomorrow', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');

  const answer = await $.tool.call(addCall('Ownership rule'));

  expect(answer.deny).toBeUndefined();
  expect(typeof answer.result).toBe('string');
  expect(reviewsOf(files).items).toEqual([
    { item: 'Ownership rule', kind: 'fact', intervalDays: 1, due: addDays(DAY, 1), history: [] },
  ]);
});

test('add_duplicate_item_is_refused_case_insensitive', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');
  await $.tool.call(addCall('Ownership rule'));

  const answer = await $.tool.call(addCall('  ownership RULE '));

  expect(answer.deny).toBeDefined();
  expect(reviewsOf(files).items).toHaveLength(1);
});

test('result_updates_interval_due_and_history', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');
  await $.tool.call(addCall('Ownership rule'));

  const answer = await $.tool.call(resultCall('ownership rule', true));

  expect(answer.deny).toBeUndefined();
  expect(typeof answer.result).toBe('string');
  expect(reviewsOf(files).items).toEqual([
    {
      item: 'Ownership rule',
      kind: 'fact',
      intervalDays: 3,
      due: addDays(DAY, 3),
      history: [{ date: DAY, recalled: true }],
    },
  ]);
});

test('result_for_unknown_item_is_refused', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');

  const answer = await $.tool.call(resultCall('Ownership rule', true));

  expect(answer.deny).toBeDefined();
  expect(typeof answer.deny).toBe('string');
  expect(files.has(REVIEWS)).toBe(false);
});

test('due_items_injected_into_block_context_oldest_first_max_10', { options: OPTIONS }, async ($, on) => {
  // Item 00 is due the least long ago, item 11 the longest; only the ten oldest may reach the tutor.
  const items = Array.from({ length: 12 }, (_, index) => ({
    item: `Item ${String(index).padStart(2, '0')}`,
    kind: 'term',
    intervalDays: 1,
    due: addDays(DAY, -(index + 1)),
    history: [],
  }));
  const files: Files = defaultFiles();
  files.set(REVIEWS, { text: JSON.stringify({ items }), version: 1 });
  arrange(on, files);
  await startSession($);

  await learn($, 'rust 45');
  const composed = await composeSections($);

  const text = composed.sections.find((section) => section.id === SECTION_ID)?.text ?? '';
  expect(text).toContain('Item 11');
  expect(text).toContain('Item 02');
  expect(text).not.toContain('Item 01');
  expect(text).not.toContain('Item 00');
  expect(text.indexOf('Item 11')).toBeLessThan(text.indexOf('Item 02'));
});

test('invalid_reviews_json_does_not_break_block_and_is_not_overwritten', { options: OPTIONS }, async ($, on) => {
  const broken = '{"items": [ this is not json';
  const files: Files = defaultFiles();
  files.set(REVIEWS, { text: broken, version: 1 });
  arrange(on, files);
  await startSession($);

  const started = await learn($, 'rust 45');
  const answer = await $.tool.call(addCall('Ownership rule'));

  expect(started.text).toContain('rust');
  expect(answer.deny).toBeDefined();
  expect(files.get(REVIEWS)?.text).toBe(broken);
});

test('compiler_error_alias_stored_as_mistake_kind_compiler', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');

  const answer = await $.tool.call({
    tool: 'mcp__learning-tunnel__learn_observe',
    category: 'compiler-error',
    concept: 'borrowing',
    evidence: 'the borrow checker rejected my loop',
  } as never);

  expect(answer.deny).toBeUndefined();
  expect(typeof answer.result).toBe('string');
  expect(logLines(files, LOG).find((entry) => entry.type === 'observation')).toMatchObject({
    category: 'mistake',
    kind: 'compiler',
  });
});

test('kind_truncated_to_40', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');
  const longKind = 'x'.repeat(55);

  await $.tool.call({
    tool: 'mcp__learning-tunnel__learn_observe',
    category: 'mistake',
    concept: 'borrowing',
    evidence: 'a short quote',
    kind: longKind,
  } as never);

  const kind = logLines(files, LOG).find((entry) => entry.type === 'observation')?.kind;
  expect(kind).toBe(longKind.slice(0, 40));
});

test('cockpit_shows_reviews_due', { options: OPTIONS }, async ($, on) => {
  const items = ['Ownership rule', 'Lifetimes'].map((item) => ({
    item,
    kind: 'fact',
    intervalDays: 1,
    due: DAY,
    history: [],
  }));
  const files: Files = defaultFiles();
  files.set(REVIEWS, { text: JSON.stringify({ items }), version: 1 });
  const { store } = arrange(on, files);
  await startSession($);
  await learn($, 'rust 45');

  const block = store.get(`learning-tunnel:block:${SESSION}`) as Block;
  const lines = paneLines(viewOf(block), NOW, 'en');

  expect(lines).toContain('Reviews due: 2');
});
