import { expect, test } from 'claude-code/testing';

import { LOCK_STALE_MS } from '../hooks/analysis';
import { reportStampOf } from '../hooks/model';
import { NOW, SESSION, STORAGE, arrange, learn, startSession, typed } from './fixtures';

// F.I.R.S.T.: every test gets a fresh in-memory file system, store and mocked clock (fixtures.ts).
// The lock and the reports are files of that file system; nothing waits for real time.
const OPTIONS = { storageDir: STORAGE };
const LOCK = `${STORAGE}/.analysis.lock`;
const reportOfBlock = (startedAt: number) => `${STORAGE}/reports/${reportStampOf(startedAt)} rust.md`;
const REPORT = reportOfBlock(NOW);
const BLOCK_KEY = `learning-tunnel:block:${SESSION}`;
const FIVE_MINUTES = 5 * 60_000;
const HOUR = 60 * 60_000;

/** A lock held by another session since `at`. */
const heldBy = (sid: string, at: number) => ({ text: JSON.stringify({ sid, at }), version: 1 });

test('spawns_with_configured_model', { options: { ...OPTIONS, analysisModel: 'sonnet' } }, async ($, on) => {
  const { seen, clock } = arrange(on);
  await startSession($);
  await learn($, 'rust 5');

  await clock.advance(FIVE_MINUTES);

  expect(seen.spawns).toHaveLength(1);
  expect(seen.spawns[0]?.model).toBe('sonnet');
});

test('writes_and_releases_lock', { options: OPTIONS }, async ($, on) => {
  const { files, store, clock } = arrange(on);
  await startSession($);
  await learn($, 'rust 5');

  await clock.advance(FIVE_MINUTES);

  expect(JSON.parse(files.get(LOCK)?.text ?? 'null')).toMatchObject({ sid: SESSION, at: NOW + FIVE_MINUTES });
  // The kit assigns no agent ids: the engine would have given the started agent this one.
  store.set(BLOCK_KEY, { ...(store.get(BLOCK_KEY) as object), agentId: 'agent-1' });

  await $.turn.complete({
    answer: 'Analysis of the block.',
    durationMs: 1000,
    isAborted: false,
    reason: 'answer',
    turnId: 'turn-1',
    agentId: 'agent-1',
  } as never);

  expect(files.has(LOCK)).toBe(false);
  expect(store.get(BLOCK_KEY)).toMatchObject({ analysis: 'done', summary: 'Analysis of the block.' });
});

test('queues_when_lock_held', { options: OPTIONS }, async ($, on) => {
  const { seen, files, store, clock } = arrange(on);
  files.set(LOCK, heldBy('other-session', NOW));
  await startSession($);
  await learn($, 'rust 5');

  await clock.advance(FIVE_MINUTES);

  expect(seen.spawns).toHaveLength(0);
  expect(store.get(BLOCK_KEY)).toMatchObject({ isEnded: true, analysis: 'pending', agentId: null });

  files.delete(LOCK);
  await typed($, 'Next question');

  expect(seen.spawns).toHaveLength(1);
  expect(store.get(BLOCK_KEY)).toMatchObject({ analysis: 'pending' });
});

test('takes_over_stale_lock', { options: OPTIONS }, async ($, on) => {
  const { seen, files, clock } = arrange(on);
  files.set(LOCK, heldBy('other-session', NOW - LOCK_STALE_MS - 1));
  await startSession($);
  await learn($, 'rust 5');

  await clock.advance(FIVE_MINUTES);

  expect(seen.spawns).toHaveLength(1);
  expect(JSON.parse(files.get(LOCK)?.text ?? 'null')).toMatchObject({ sid: SESSION });
});

test('skips_when_report_exists', { options: OPTIONS }, async ($, on) => {
  const { seen, files, store, clock } = arrange(on);
  files.set(LOCK, heldBy('other-session', NOW));
  await startSession($);
  await learn($, 'rust 5');
  await clock.advance(FIVE_MINUTES);
  expect(store.get(BLOCK_KEY)).toMatchObject({ analysis: 'pending' });
  files.set(REPORT, { text: '# Report', version: 1 });

  await typed($, 'Next question');

  expect(seen.spawns).toHaveLength(0);
  expect(store.get(BLOCK_KEY)).toMatchObject({ analysis: 'done' });
});

test('report_exists_check_uses_block_start_time', { options: OPTIONS }, async ($, on) => {
  const { seen, files, store, clock } = arrange(on);
  files.set(LOCK, heldBy('other-session', NOW));
  await startSession($);
  await learn($, 'rust 5');
  await clock.advance(FIVE_MINUTES);
  // Another block of the same topic and day, started 30 minutes earlier, has its report.
  files.set(reportOfBlock(NOW - 30 * 60_000), { text: '# Earlier block', version: 1 });
  files.delete(LOCK);

  await typed($, 'Next question');

  expect(seen.spawns).toHaveLength(1);
  expect(store.get(BLOCK_KEY)).toMatchObject({ analysis: 'pending' });

  files.set(REPORT, { text: '# Report', version: 1 });
  await typed($, 'Another question');

  expect(seen.spawns).toHaveLength(1);
  expect(store.get(BLOCK_KEY)).toMatchObject({ analysis: 'done' });
});

test('two_blocks_same_day_get_distinct_reports', { options: OPTIONS }, async ($, on) => {
  const { seen, files, clock } = arrange(on);
  files.set(reportOfBlock(NOW), { text: '# First block', version: 1 });
  await clock.set(NOW + HOUR);
  await startSession($);
  await learn($, 'rust 5');

  await clock.advance(FIVE_MINUTES);

  expect(seen.spawns).toHaveLength(1);
  const prompt = seen.spawns[0]?.prompt ?? '';
  expect(prompt).toContain(`Write the report to ${reportOfBlock(NOW + HOUR)}`);
  expect(prompt).toContain(reportOfBlock(NOW));
  expect(reportOfBlock(NOW + HOUR)).not.toBe(reportOfBlock(NOW));
});

test('marks_failed_on_deny', { options: OPTIONS }, async ($, on) => {
  const { seen, files, store, clock } = arrange(on, undefined, { spawnDeny: 'refused' });
  await startSession($);
  await learn($, 'rust 5');

  await clock.advance(FIVE_MINUTES);

  expect(seen.toasts).toContain('Analysis could not start');
  expect(store.get(BLOCK_KEY)).toMatchObject({ analysis: 'failed' });
  expect(files.has(LOCK)).toBe(false);
});

test('brief_lists_only_last_three_reports', { options: OPTIONS }, async ($, on) => {
  const { seen, files, clock } = arrange(on);
  for (const day of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']) {
    files.set(`${STORAGE}/reports/${day}-1000 rust.md`, { text: '# Report', version: 1 });
  }
  files.set(`${STORAGE}/reports/2026-12-06-1000 other.md`, { text: '# Other', version: 1 });
  await startSession($);
  await learn($, 'rust 5');

  await clock.advance(FIVE_MINUTES);

  const prompt = seen.spawns[0]?.prompt ?? '';
  expect(prompt).toContain(`${STORAGE}/reports/2026-12-05-1000 rust.md`);
  expect(prompt).toContain(`${STORAGE}/reports/2026-12-04-1000 rust.md`);
  expect(prompt).toContain(`${STORAGE}/reports/2026-12-03-1000 rust.md`);
  expect(prompt).not.toContain('2026-12-02-1000 rust.md');
  expect(prompt).not.toContain('2026-12-01-1000 rust.md');
  expect(prompt).not.toContain('2026-12-06-1000 other.md');
});

test('brief_asks_for_per_type_sections', { options: OPTIONS }, async ($, on) => {
  const { seen, clock } = arrange(on);
  await startSession($);
  await learn($, 'rust 5');

  await clock.advance(FIVE_MINUTES);

  const prompt = seen.spawns[0]?.prompt ?? '';
  expect(prompt).toContain('"What works" and "Recurring problems"');
  expect(prompt).toContain('Group "What works" and "Recurring problems" by learning type');
  expect(prompt).toContain('one subsection per learning type that has had blocks');
  expect(prompt).toContain('learner-wide summary first');
});

test('brief_names_learning_type', { options: OPTIONS }, async ($, on) => {
  const { seen, clock } = arrange(on);
  await startSession($);
  await learn($, 'rust 5 code');

  await clock.advance(FIVE_MINUTES);

  const prompt = seen.spawns[0]?.prompt ?? '';
  expect(prompt).toContain('Learning type of this block: code.');
});

test('brief_forbids_editing_reviews_file', { options: OPTIONS }, async ($, on) => {
  const { seen, clock } = arrange(on);
  await startSession($);
  await learn($, 'rust 5');

  await clock.advance(FIVE_MINUTES);

  const prompt = seen.spawns[0]?.prompt ?? '';
  expect(prompt).toContain(`${STORAGE}/topics/rust.reviews.json`);
  expect(prompt).toContain('Never edit the reviews file');
  expect(prompt).toContain('Name the review items that keep failing');
});
