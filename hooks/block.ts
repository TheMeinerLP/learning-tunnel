import type { EngineInterface } from 'claude-code';

import type { Block, ReviewFile } from '../types';
import { requestAnalysis } from './analysis';
import { buildContext, dayOf, jsonLine, readTopicType, slugify, statusLine, viewOf } from './model';
import { appendText, readText, storageFile } from './storage';
import { seedStorage, type Settings } from './settings';
import { strings } from './i18n';
import { dueItems, dueSection, parseReviews } from './reviews';

type Handle = ReturnType<EngineInterface['clock']['after']>;

/** Running timers per session: block end and status line. They end with the module. */
const ends = new Map<string, Handle>();
const ticks = new Map<string, Handle>();
const TICK_MS = 30_000;

const VIEW = { plugin: 'learning-tunnel', key: 'view' } as const;

const blockKey = (sid: string): string => `learning-tunnel:block:${sid}`;

function isBlock(value: unknown): value is Block {
  return typeof value === 'object' && value !== null && 'blockId' in value;
}

export async function loadBlock($: EngineInterface, sid: string): Promise<Block | undefined> {
  const value = await $.store.get(blockKey(sid));
  return isBlock(value) ? value : undefined;
}

/** The block, if it is running (not ended). */
export async function runningBlock($: EngineInterface, sid: string): Promise<Block | undefined> {
  const block = await loadBlock($, sid);
  return block && !block.isEnded ? block : undefined;
}

async function saveBlock($: EngineInterface, sid: string, block: Block): Promise<void> {
  await $.store.set(blockKey(sid), block);
  await $.state.set(VIEW, viewOf(block));
}

/** Changes the stored block through a function, on its latest state. */
export async function patchBlock(
  $: EngineInterface,
  sid: string,
  change: (block: Block) => Block,
): Promise<Block | undefined> {
  const block = await loadBlock($, sid);
  if (!block) return undefined;
  const next = change(block);
  await saveBlock($, sid, next);
  return next;
}

/** Starts a block: seeds missing default files, then reads rules, profile and topic into the block context. */
export async function startBlock(
  $: EngineInterface,
  sid: string,
  topic: string,
  minutes: number,
  settings: Settings,
): Promise<Block> {
  const now = await $.clock.now();
  const slug = slugify(topic);
  const storageDir = settings.storageDir;
  await seedStorage($, settings);
  const rules = await readText($, storageFile.rules(storageDir));
  const profile = await readText($, storageFile.profile(storageDir));
  const topicState = await readText($, storageFile.topic(storageDir, slug));
  const topicRules = await readText($, storageFile.topicRules(storageDir, slug));
  const learningType = readTopicType(topicState);
  // An unreadable reviews file counts as empty: the block starts, and the file is left for the learner to fix.
  const reviewsText = await readText($, storageFile.reviews(storageDir, slug));
  const parsedReviews = parseReviews(reviewsText);
  const queue: ReviewFile = parsedReviews === 'invalid' ? { items: [] } : parsedReviews;
  const today = dayOf(now);
  const reviewsDue = queue.items.filter((entry) => entry.due <= today).length;
  const dueBlock = dueSection(strings(settings.language), dueItems(queue, today));
  const block: Block = {
    blockId: `${slug}-${now}`,
    topic: topic.trim(),
    slug,
    storageDir,
    goal: null,
    startedAt: now,
    endsAt: now + minutes * 60_000,
    stage: '',
    chain: [],
    parked: 0,
    parkedLast: [],
    lastPromptAt: null,
    logPath: storageFile.log(storageDir, dayOf(now), slug),
    context: [buildContext(topic.trim(), profile, topicState, rules, topicRules, learningType), dueBlock]
      .filter((section) => section !== '')
      .join('\n\n'),
    isEnded: false,
    pendingExitRitual: false,
    lang: settings.language,
    learningType,
    reviewsDue,
    agentId: null,
    analysis: 'none',
    summary: null,
  };
  await saveBlock($, sid, block);
  armEnd($, sid, block, now, settings);
  ensureTicker($, sid);
  await refresh($, sid);
  return block;
}

/** Sets the end timer. If the end is already past, the block stays until the next prompt. */
export function armEnd(
  $: EngineInterface,
  sid: string,
  block: Block,
  now: number,
  settings: Settings,
): void {
  ends.get(sid)?.cancel();
  ends.delete(sid);
  if (block.isEnded || block.endsAt <= now) return;
  ends.set(
    sid,
    $.clock.after(block.endsAt - now, () => {
      void finishBlock($, sid, settings);
    }),
  );
}

export function ensureTicker($: EngineInterface, sid: string): void {
  if (ticks.has(sid)) return;
  ticks.set(
    sid,
    $.clock.every(TICK_MS, () => {
      void refresh($, sid);
    }),
  );
}

function stopTicker(sid: string): void {
  ticks.get(sid)?.cancel();
  ticks.delete(sid);
}

/** Redraws the status line, or clears it and the ticker if no block runs. */
export async function refresh($: EngineInterface, sid: string): Promise<void> {
  const block = await loadBlock($, sid);
  if (!block || block.isEnded) {
    $.ui.status(undefined);
    stopTicker(sid);
    return;
  }
  $.ui.status(statusLine(block, await $.clock.now()));
}

/** After `--resume` or a session start: restore the timer and the status line. */
export async function resumeSession($: EngineInterface, sid: string, settings: Settings): Promise<void> {
  const block = await runningBlock($, sid);
  if (!block) return;
  armEnd($, sid, block, await $.clock.now(), settings);
  ensureTicker($, sid);
  await refresh($, sid);
}

const MINUTE_MS = 60_000;

/**
 * Ends the block: toast, the block line in its log, the analysis (queued under the lock, see analysis.ts)
 * and `pendingExitRitual`, so the tutor asks the recall questions at the next prompt.
 * `endedEarly` is true only for `/learn stop` before the planned end.
 */
export async function finishBlock(
  $: EngineInterface,
  sid: string,
  settings: Settings,
  endedEarly: boolean = false,
): Promise<Block | undefined> {
  const current = await loadBlock($, sid);
  if (!current || current.isEnded) return current;
  ends.get(sid)?.cancel();
  ends.delete(sid);
  const now = await $.clock.now();
  const plannedMinutes = (current.endsAt - current.startedAt) / MINUTE_MS;
  const actualMinutes = Math.round(Math.min(plannedMinutes, (now - current.startedAt) / MINUTE_MS) * 10) / 10;
  await appendText(
    $,
    current.logPath,
    jsonLine({
      type: 'block',
      blockId: current.blockId,
      topic: current.topic,
      learningType: current.learningType,
      plannedMinutes,
      actualMinutes,
      endedEarly,
      parked: current.parked,
    }),
  );
  const ended: Block = { ...current, isEnded: true, pendingExitRitual: true };
  await saveBlock($, sid, ended);
  $.ui.toast(strings(ended.lang).blockEndedToast);
  $.ui.status(undefined);
  stopTicker(sid);
  return requestAnalysis($, sid, ended, settings);
}
