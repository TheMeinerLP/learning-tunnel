import type { EngineInterface } from 'claude-code';

import type { Block } from '../types';
import { loadBlock, patchBlock } from './block';
import { analysisPrompt, dayOf, reportStampOf } from './model';
import { strings } from './i18n';
import type { Settings } from './settings';
import { storageFile } from './storage';

/** A lock older than this counts as stale and is taken over. */
export const LOCK_STALE_MS = 15 * 60_000;
/** The brief names at most this many earlier reports of the topic. */
const EARLIER_REPORTS = 3;
/** Attempts to take the lock when it changes between the check and the write. */
const CLAIM_TRIES = 3;
const REPORT_PREFIX = /^\d{4}-\d{2}-\d{2}-\d{4} /;

/** The lock file: the session that holds it, when it was taken, and the analysis agent once started. */
type Lock = { sid: string; at: number; agentId?: string };
type LockFile = { lock: Lock | undefined; version: number };

function isLock(value: unknown): value is Lock {
  if (typeof value !== 'object' || value === null) return false;
  const lock = value as Record<string, unknown>;
  return typeof lock.sid === 'string' && typeof lock.at === 'number';
}

/** The lock file with its version, `undefined` if there is none. A file that is not a lock holds no lock. */
async function readLockFile($: EngineInterface, path: string): Promise<LockFile | undefined> {
  if (!(await $.fs.exists(path))) return undefined;
  try {
    const { version } = await $.fs.stat(path);
    if (version === undefined) return undefined;
    const text = await $.fs.read(path);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }
    return { lock: isLock(parsed) ? parsed : undefined, version };
  } catch {
    return undefined;
  }
}

/**
 * Takes the lock for `sid`. Answers the version it was written at, or `undefined` while
 * another session holds a lock that is not stale. A stale lock is written over at its version.
 */
async function takeLock($: EngineInterface, dir: string, sid: string, now: number): Promise<number | undefined> {
  const path = storageFile.lock(dir);
  const claim = `${JSON.stringify({ sid, at: now })}\n`;
  for (let attempt = 0; attempt < CLAIM_TRIES; attempt++) {
    const created = await $.fs.write(path, claim, { ifVersion: 0 });
    if (created.isSet) return created.version;
    const held = await readLockFile($, path);
    if (held === undefined) continue;
    if (held.lock !== undefined && now - held.lock.at < LOCK_STALE_MS) return undefined;
    const taken = await $.fs.write(path, claim, { ifVersion: held.version });
    if (taken.isSet) return taken.version;
  }
  return undefined;
}

/** Records the started analysis agent in the lock, so its end can release the lock. */
async function recordAgent(
  $: EngineInterface,
  dir: string,
  sid: string,
  at: number,
  agentId: string,
  version: number,
): Promise<void> {
  const lock: Lock = { sid, at, agentId };
  await $.fs.write(storageFile.lock(dir), `${JSON.stringify(lock)}\n`, { ifVersion: version });
}

/** Removes the lock when `owns` says it is ours. Removal is conditional on the version that was read. */
async function releaseLock(
  $: EngineInterface,
  dir: string,
  owns: (lock: Lock) => boolean,
): Promise<void> {
  const path = storageFile.lock(dir);
  const held = await readLockFile($, path);
  if (held?.lock === undefined || !owns(held.lock)) return;
  await $.fs.remove(path, { ifVersion: held.version });
}

/** True while the analysis agent named in the lock is running and the lock is not stale. */
async function holdsAgent($: EngineInterface, dir: string, agentId: string, now: number): Promise<boolean> {
  const lock = (await readLockFile($, storageFile.lock(dir)))?.lock;
  return lock !== undefined && lock.agentId === agentId && now - lock.at < LOCK_STALE_MS;
}

/** This block's report: named by its start time, so two blocks of one topic on one day differ. */
const reportOf = (block: Block): string =>
  storageFile.report(block.storageDir, reportStampOf(block.startedAt), block.slug);

/**
 * The last reports of the topic, newest first, at most three, without this block's own report.
 * The names start with a fixed-width `YYYY-MM-DD-HHMM` stamp, so sorting the names sorts by time.
 */
async function earlierReports(
  $: EngineInterface,
  dir: string,
  slug: string,
  own: string,
): Promise<string[]> {
  const folder = `${dir}/reports`;
  const entries = await $.fs.list(folder).catch(() => []);
  return entries
    .filter(
      (entry) =>
        entry.kind === 'file' &&
        REPORT_PREFIX.test(entry.name) &&
        entry.name.endsWith(` ${slug}.md`) &&
        `${folder}/${entry.name}` !== own,
    )
    .map((entry) => entry.name)
    .sort()
    .reverse()
    .slice(0, EARLIER_REPORTS)
    .map((name) => `${folder}/${name}`);
}

/** Changes the block only while it is still the one the analysis belongs to: a new block may have replaced it. */
async function patchOwn(
  $: EngineInterface,
  sid: string,
  blockId: string,
  change: (block: Block) => Block,
): Promise<Block | undefined> {
  const current = await loadBlock($, sid);
  if (!current || current.blockId !== blockId) return undefined;
  return patchBlock($, sid, change);
}

/**
 * Starts the analysis of an ended block under the lock. While another session holds the lock,
 * the block stays `pending` without an agent; `resumePendingAnalyses` retries it later.
 */
export async function requestAnalysis(
  $: EngineInterface,
  sid: string,
  block: Block,
  settings: Settings,
): Promise<Block> {
  const t = strings(block.lang);
  const dir = block.storageDir;
  const pending =
    (await patchOwn($, sid, block.blockId, (b) => ({ ...b, analysis: 'pending', agentId: null }))) ?? block;
  const now = await $.clock.now();
  const version = await takeLock($, dir, sid, now);
  if (version === undefined) return pending;

  const fail = async (): Promise<Block> => {
    await releaseLock($, dir, (lock) => lock.sid === sid);
    $.ui.toast(t.analysisFailedToast);
    return (await patchOwn($, sid, block.blockId, (b) => ({ ...b, analysis: 'failed' }))) ?? pending;
  };

  const files = {
    log: block.logPath,
    profile: storageFile.profile(dir),
    topic: storageFile.topic(dir, block.slug),
    report: reportOf(block),
    earlier: await earlierReports($, dir, block.slug, reportOf(block)),
    reviews: storageFile.reviews(dir, block.slug),
  };
  try {
    const started = await $.agent.spawn({
      prompt: analysisPrompt(block, files, dayOf(block.startedAt)),
      description: t.analysisDescription(block.topic),
      model: settings.analysisModel,
    });
    if (started.deny !== undefined) return fail();
    const agentId = started.agentId ?? null;
    if (agentId !== null) await recordAgent($, dir, sid, now, agentId, version);
    return (
      (await patchOwn($, sid, block.blockId, (b) => ({ ...b, agentId, analysis: 'pending' }))) ?? pending
    );
  } catch {
    return fail();
  }
}

/**
 * Resumes an interrupted analysis of the session's block. A block whose report exists is done;
 * otherwise the analysis is asked for again, unless its agent still holds the lock.
 */
export async function resumePendingAnalyses(
  $: EngineInterface,
  sid: string,
  settings: Settings,
): Promise<void> {
  const block = await loadBlock($, sid);
  if (!block || !block.isEnded || block.analysis !== 'pending') return;
  if (await $.fs.exists(reportOf(block))) {
    await patchOwn($, sid, block.blockId, (b) => ({ ...b, analysis: 'done' }));
    return;
  }
  if (block.agentId !== null && (await holdsAgent($, block.storageDir, block.agentId, await $.clock.now()))) {
    return;
  }
  await requestAnalysis($, sid, block, settings);
}

/**
 * Takes the answer of the analysis agent if it belongs to the session's block. The summary goes to
 * the block and the lock is released, also when the block has been replaced since the agent started.
 */
export async function recordAnalysis(
  $: EngineInterface,
  sid: string,
  agentId: string,
  answer: string,
): Promise<boolean> {
  const block = await loadBlock($, sid);
  if (!block) return false;
  const matched = block.agentId === agentId;
  if (matched) {
    const summary = answer.split('\n').slice(0, 5).join('\n').slice(0, 600);
    await patchOwn($, sid, block.blockId, (current) => ({ ...current, summary, analysis: 'done' }));
    $.ui.toast(strings(block.lang).analysisReadyToast);
  }
  await releaseLock($, block.storageDir, (lock) => lock.agentId === agentId || (matched && lock.sid === sid));
  return matched;
}
