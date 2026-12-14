import { expect, test } from 'claude-code/testing';

import { dayOf, promptFeatures } from '../hooks/model';
import { strings } from '../hooks/i18n';
import type { ReviewFile } from '../types';
import {
  STORAGE,
  NOW,
  arrange,
  composeSections,
  defaultFiles,
  learn,
  logLines,
  startSession,
  typed,
  type Files,
} from './fixtures';

// F.I.R.S.T.: every test gets a fresh in-memory file system and store and a mocked clock
// (see fixtures.ts). Dates come from the injected clock, nothing waits for real time.
const OPTIONS = { storageDir: STORAGE };
const DAY = dayOf(NOW);
const REVIEWS = `${STORAGE}/topics/rust.reviews.json`;
const LOG = `${STORAGE}/logs/${DAY} rust.jsonl`;
const SECTION_ID = 'learning-tunnel:tunnel';
const MINUTE = 60_000;

const addCall = (item: string, kind = 'fact') =>
  ({ tool: 'mcp__learning-tunnel__learn_review', action: 'add', item, kind }) as never;
const resultCall = (item: string, recalled: boolean, confidence?: unknown) =>
  ({ tool: 'mcp__learning-tunnel__learn_review', action: 'result', item, recalled, confidence }) as never;
const observeCall = (category: string) =>
  ({
    tool: 'mcp__learning-tunnel__learn_observe',
    category,
    concept: 'ownership',
    evidence: 'I would move it into the function.',
  }) as never;

function reviewsOf(files: Files): ReviewFile {
  return JSON.parse(files.get(REVIEWS)?.text ?? '{"items":[]}') as ReviewFile;
}

test('features_count_questions_and_words', () => {
  expect(promptFeatures('Why? How do I fix this? ok')).toMatchObject({ questionMarks: 2, words: 7 });
});

test('detects_fenced_and_indented_code', () => {
  expect(promptFeatures('Look at this:\n```ts\nconst a = 1;\n```').hasCode).toBe(true);
  expect(promptFeatures('Look at this:\n    const a = 1;').hasCode).toBe(true);
  expect(promptFeatures('Just prose here.').hasCode).toBe(false);
});

test('detects_corrections_en_de', () => {
  expect(promptFeatures('No, I meant the other file.').isCorrection).toBe(true);
  expect(promptFeatures('Nein, ich meinte die andere Datei.').isCorrection).toBe(true);
  expect(promptFeatures('Sorry, correction: the port is 8080.').isCorrection).toBe(true);
  expect(promptFeatures('What is ownership?').isCorrection).toBe(false);
});

test('guesses_language_or_null', () => {
  expect(promptFeatures('What is the difference between a list and a tuple in the language').lang).toBe('en');
  expect(promptFeatures('Was ist der Unterschied zwischen einer Liste und einem Tupel und wie geht das mit der Funktion?').lang).toBe('de');
  expect(promptFeatures('ok').lang).toBeNull();
});

test('prompt_line_carries_features', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');

  await typed($, 'What is the ownership rule and how does it work?');

  expect(logLines(files, LOG).find((entry) => entry.type === 'prompt')).toMatchObject({
    questionMarks: 1,
    hasCode: false,
    isCorrection: false,
    lang: 'en',
    words: 10,
  });
});

test('review_result_stores_confidence', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');
  await $.tool.call(addCall('Ownership rule'));

  const answer = await $.tool.call(resultCall('Ownership rule', true, 4));

  expect(answer.deny).toBeUndefined();
  expect(reviewsOf(files).items[0]?.history).toEqual([{ date: DAY, recalled: true, confidence: 4 }]);
});

test('confidence_out_of_range_refused', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');
  await $.tool.call(addCall('Ownership rule'));

  for (const confidence of [0, 6]) {
    const answer = await $.tool.call(resultCall('Ownership rule', true, confidence));
    expect(answer.deny, `confidence ${confidence} must be refused`).toContain('1 to 5');
  }
  expect(reviewsOf(files).items[0]?.history).toEqual([]);
});

test('block_line_logged_at_end_with_actual_minutes', { options: OPTIONS }, async ($, on) => {
  const { files, clock } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');
  await clock.advance(20 * MINUTE);

  await learn($, 'stop');

  expect(logLines(files, LOG).find((entry) => entry.type === 'block')).toMatchObject({
    type: 'block',
    topic: 'rust',
    learningType: null,
    plannedMinutes: 45,
    actualMinutes: 20,
    endedEarly: true,
  });
});

test('block_line_carries_parked_count', { options: OPTIONS }, async ($, on) => {
  const { files, clock } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');
  await typed($, 'park: first thought');
  await typed($, 'park: second thought');
  await clock.advance(20 * MINUTE);

  await learn($, 'stop');

  expect(logLines(files, LOG).find((entry) => entry.type === 'block')).toMatchObject({ parked: 2 });
});

test('transfer_categories_accepted', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');

  const succeeded = await $.tool.call(observeCall('transfer-succeeded'));
  const failed = await $.tool.call(observeCall('transfer-failed'));

  expect(succeeded.deny).toBeUndefined();
  expect(failed.deny).toBeUndefined();
  const categories = logLines(files, LOG)
    .filter((entry) => entry.type === 'observation')
    .map((entry) => entry.category);
  expect(categories).toEqual(['transfer-succeeded', 'transfer-failed']);
});

test('context_asks_for_confidence_before_recall', { options: OPTIONS }, async ($, on) => {
  // One review is due today, so the block context carries the recall section.
  const files: Files = defaultFiles();
  const due = { items: [{ item: 'Ownership rule', kind: 'fact', intervalDays: 1, due: DAY, history: [] }] };
  files.set(REVIEWS, { text: JSON.stringify(due), version: 1 });
  arrange(on, files);
  await startSession($);

  await learn($, 'rust 45');
  const composed = await composeSections($);

  const text = composed.sections.find((section) => section.id === SECTION_ID)?.text ?? '';
  expect(text).toContain('How sure are you, 1–5?');
  expect(strings('de').reviewHeading).toContain('Wie sicher bist du, 1–5?');
});
