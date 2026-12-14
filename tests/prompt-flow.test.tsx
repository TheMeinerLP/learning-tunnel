import { expect, test } from 'claude-code/testing';

import { dayOf } from '../hooks/model';
import { NOW, SESSION, STORAGE, arrange, learn, logLines, startSession, typed } from './fixtures';

// F.I.R.S.T.: every test gets a fresh in-memory file system, store and mocked clock (fixtures.ts).
// Nothing waits for real time; the block end is reached by advancing the mocked clock.
const OPTIONS = { storageDir: STORAGE };
const LOG = `${STORAGE}/logs/${dayOf(NOW)} rust.jsonl`;
const PARKING = `${STORAGE}/parking.md`;
const BLOCK_KEY = `learning-tunnel:block:${SESSION}`;
const FIVE_MINUTES = 5 * 60_000;
const EXIT_RITUAL_MARK = 'where you start next time';

test('park_after_end_is_parked_and_keeps_ritual', { options: OPTIONS }, async ($, on) => {
  const { seen, files, store, clock } = arrange(on);
  await startSession($);
  await learn($, 'rust 5');
  await clock.advance(FIVE_MINUTES);

  const parked = await typed($, 'park: buy milk');

  expect(parked.drop).toBe('parked');
  expect(files.get(PARKING)?.text ?? '').toContain('buy milk');
  expect(store.get(BLOCK_KEY)).toMatchObject({ isEnded: true, pendingExitRitual: true });

  await typed($, 'Okay, go on');

  expect(seen.passed.at(-1)?.context.join('\n')).toContain(EXIT_RITUAL_MARK);
});

test('first_ordinary_prompt_after_end_gets_exit_ritual_once', { options: OPTIONS }, async ($, on) => {
  const { seen, clock } = arrange(on);
  await startSession($);
  await learn($, 'rust 5');
  await clock.advance(FIVE_MINUTES);

  await typed($, 'First question after the block');
  await typed($, 'Second question after the block');

  expect(seen.passed).toHaveLength(2);
  expect(seen.passed[0]?.context.join('\n')).toContain(EXIT_RITUAL_MARK);
  expect(seen.passed[1]?.context.join('\n')).not.toContain(EXIT_RITUAL_MARK);
});

test('no_block_record_park_passes_through', { options: OPTIONS }, async ($, on) => {
  const { seen, files } = arrange(on);
  await startSession($);

  const result = await typed($, 'park: not parked');

  expect(result.drop).toBeUndefined();
  expect(seen.passed.map((p) => p.text)).toEqual(['park: not parked']);
  expect(files.has(PARKING)).toBe(false);
});

test('commands_are_never_logged', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');

  await $.prompt.submit({
    text: '/learn status',
    command: 'learn',
    wait: false,
    origin: { kind: 'composer' },
  } as never);

  expect(logLines(files, LOG).filter((entry) => entry.type === 'prompt')).toHaveLength(0);
});

test('end_detected_on_prompt_after_resume', { options: OPTIONS }, async ($, on) => {
  const { seen, clock, store } = arrange(on);
  await startSession($);
  await learn($, 'rust 5');
  // The timer is lost (session closed): the stored end lies in the past when the next prompt arrives.
  const block = store.get(BLOCK_KEY) as Record<string, unknown>;
  store.set(BLOCK_KEY, { ...block, endsAt: NOW - 1 });
  await clock.set(NOW + 1_000);

  const result = await typed($, 'Back again');

  expect(store.get(BLOCK_KEY)).toMatchObject({ isEnded: true, analysis: 'pending' });
  expect(seen.spawns).toHaveLength(1);
  expect(seen.passed.at(-1)?.context.join('\n')).toContain(EXIT_RITUAL_MARK);
  expect(result.text).toBe('Back again');
});

test('tool_refuses_without_running_block', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on);
  await startSession($);

  const observe = await $.tool.call({
    tool: 'mcp__learning-tunnel__learn_observe',
    category: 'flow',
    concept: 'ownership',
    evidence: 'whatever',
  } as never);
  const progress = await $.tool.call({
    tool: 'mcp__learning-tunnel__learn_progress',
    stage: 'Ownership',
  } as never);

  expect(observe.deny).toContain('No learning block running');
  expect(progress.deny).toContain('No learning block running');
  expect(files.has(LOG)).toBe(false);
});
