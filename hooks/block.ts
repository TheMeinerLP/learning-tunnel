import type { EngineInterface } from 'claude-code';

import type { Block } from '../types';
import {
  analysisPrompt,
  buildContext,
  dayOf,
  slugify,
  statusLine,
  viewOf,
} from './model';
import { readText, storageFile } from './storage';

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

/**
 * The storage directory: the `storageDir` option if set, else `~/.learning-tunnel`.
 * (Tilde expansion and the other settings come in a later step.)
 */
export async function resolveStorageDir(
  $: EngineInterface,
  configured: unknown,
): Promise<string> {
  if (typeof configured === 'string' && configured.trim() !== '') return configured.trim();
  const home = (await $.env.get('HOME')) ?? '';
  return home === '' ? '.learning-tunnel' : `${home}/.learning-tunnel`;
}

export async function startBlock(
  $: EngineInterface,
  sid: string,
  topic: string,
  minutes: number,
  storageDir: string,
): Promise<Block> {
  const now = await $.clock.now();
  const slug = slugify(topic);
  const profile = await readText($, storageFile.profile(storageDir));
  const topicState = await readText($, storageFile.topic(storageDir, slug));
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
    context: buildContext(topic.trim(), profile, topicState),
    isEnded: false,
    pendingExitRitual: false,
    agentId: null,
    analysis: 'none',
    summary: null,
  };
  await saveBlock($, sid, block);
  armEnd($, sid, block, now);
  ensureTicker($, sid);
  await refresh($, sid);
  return block;
}

/** Sets the end timer. If the end is already past, the block stays until the next prompt. */
export function armEnd($: EngineInterface, sid: string, block: Block, now: number): void {
  ends.get(sid)?.cancel();
  ends.delete(sid);
  if (block.isEnded || block.endsAt <= now) return;
  ends.set(
    sid,
    $.clock.after(block.endsAt - now, () => {
      void finishBlock($, sid);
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
export async function resumeSession($: EngineInterface, sid: string): Promise<void> {
  const block = await runningBlock($, sid);
  if (!block) return;
  armEnd($, sid, block, await $.clock.now());
  ensureTicker($, sid);
  await refresh($, sid);
}

/**
 * Ends the block: toast, brief for the analysis agent (Haiku), and
 * `pendingExitRitual`, so the tutor asks the recall questions at the next prompt.
 */
export async function finishBlock($: EngineInterface, sid: string): Promise<Block | undefined> {
  const current = await loadBlock($, sid);
  if (!current || current.isEnded) return current;
  ends.get(sid)?.cancel();
  ends.delete(sid);
  const ended: Block = { ...current, isEnded: true, pendingExitRitual: true };
  await saveBlock($, sid, ended);
  $.ui.toast('Block ended');
  $.ui.status(undefined);
  stopTicker(sid);

  const day = dayOf(ended.startedAt);
  const prompt = analysisPrompt(
    ended,
    {
      log: ended.logPath,
      profile: storageFile.profile(ended.storageDir),
      topic: storageFile.topic(ended.storageDir, ended.slug),
      report: storageFile.report(ended.storageDir, day, ended.slug),
    },
    day,
  );
  try {
    const started = await $.agent.spawn({
      prompt,
      description: `Learning block analysis ${ended.topic}`,
      model: 'haiku',
    });
    if (started.deny !== undefined) {
      $.ui.toast('Analysis could not start');
      return patchBlock($, sid, (block) => ({ ...block, analysis: 'failed' }));
    }
    const agentId = started.agentId ?? null;
    return patchBlock($, sid, (block) => ({ ...block, agentId, analysis: 'pending' }));
  } catch {
    $.ui.toast('Analysis could not start');
    return patchBlock($, sid, (block) => ({ ...block, analysis: 'failed' }));
  }
}

/** Takes the answer of the analysis agent if it belongs to this block. */
export async function recordAnalysis(
  $: EngineInterface,
  sid: string,
  agentId: string,
  answer: string,
): Promise<boolean> {
  const block = await loadBlock($, sid);
  if (!block || block.agentId !== agentId) return false;
  const summary = answer.split('\n').slice(0, 5).join('\n').slice(0, 600);
  await patchBlock($, sid, (current) => ({ ...current, summary, analysis: 'done' }));
  $.ui.toast('Analysis ready');
  return true;
}
