import type { EngineInterface } from 'claude-code';

import type { Block } from '../types';
import { filterText, jsonLine, parkLine, promptFeatures } from './model';
import { patchBlock } from './block';
import { appendText, storageFile } from './storage';
import { strings } from './i18n';

/** Appends `park:` lines to the parking lot and counts them in the block. */
export async function parkEntries(
  $: EngineInterface,
  sid: string,
  block: Block,
  texts: readonly string[],
  now: number,
): Promise<void> {
  if (texts.length === 0) return;
  const filtered = texts.map(filterText);
  const lines = filtered.map((text) => `${parkLine(now, block.topic, text)}\n`).join('');
  await appendText($, storageFile.parking(block.storageDir), lines);
  await patchBlock($, sid, (current) => ({
    ...current,
    parked: current.parked + filtered.length,
    parkedLast: [...current.parkedLast, ...filtered].slice(-3),
  }));
  $.ui.toast(strings(block.lang).parkedToast);
}

/** Appends a prompt as a JSONL line to the block's log. */
export async function logPrompt(
  $: EngineInterface,
  sid: string,
  block: Block,
  text: string,
  now: number,
): Promise<void> {
  const previous = block.lastPromptAt ?? block.startedAt;
  const line = jsonLine({
    type: 'prompt',
    ts: new Date(now).toISOString(),
    topic: block.topic,
    blockId: block.blockId,
    stage: block.stage,
    text: filterText(text),
    length: text.length,
    ...promptFeatures(text),
    secondsSincePrevious: Math.round((now - previous) / 1000),
  });
  await appendText($, block.logPath, line);
  await patchBlock($, sid, (current) => ({ ...current, lastPromptAt: now }));
}
