import { expect, test } from 'claude-code/testing';

import { LOCK_STALE_MS } from '../hooks/analysis';
import { dayOf } from '../hooks/model';
import { NOW, SESSION, STORAGE, arrange, learn, startSession, typed } from './fixtures';

// F.I.R.S.T.: every test gets a fresh in-memory file system, store and mocked clock (fixtures.ts).
// The lock and the reports are files of that file system; nothing waits for real time.
const OPTIONS = { storageDir: STORAGE };
const LOCK = `${STORAGE}/.analysis.lock`;
const REPORT = `${STORAGE}/reports/${dayOf(NOW)} rust.md`;
const BLOCK_KEY = `learning-tunnel:block:${SESSION}`;
const FIVE_MINUTES = 5 * 60_000;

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
    files.set(`${STORAGE}/reports/${day} rust.md`, { text: '# Report', version: 1 });
  }
  files.set(`${STORAGE}/reports/2026-12-06 other.md`, { text: '# Other', version: 1 });
  await startSession($);
  await learn($, 'rust 5');

  await clock.advance(FIVE_MINUTES);

  const prompt = seen.spawns[0]?.prompt ?? '';
  expect(prompt).toContain(`${STORAGE}/reports/2026-12-05 rust.md`);
  expect(prompt).toContain(`${STORAGE}/reports/2026-12-04 rust.md`);
  expect(prompt).toContain(`${STORAGE}/reports/2026-12-03 rust.md`);
  expect(prompt).not.toContain('2026-12-02 rust.md');
  expect(prompt).not.toContain('2026-12-01 rust.md');
  expect(prompt).not.toContain('2026-12-06 other.md');
});
