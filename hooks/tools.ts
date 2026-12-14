import type { EngineInterface, ToolCallResult } from 'claude-code';

import { CATEGORIES, EVIDENCE_MAX, filterText, isLearningType, jsonLine, truncate } from './model';
import { patchBlock, runningBlock } from './block';
import { appendText, setTopicType } from './storage';

type Args = Record<string, unknown>;

const deny = (reason: string): ToolCallResult => ({ deny: reason });
// Text, not an object: an MCP tool's result must match its output schema (string or content blocks).
const ok: ToolCallResult = { result: 'ok' };

function text(args: Args, key: string): string | undefined {
  const value = args[key];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

/** `learn_observe`: appends the tutor's observation as JSONL to the block's log. */
export async function recordObservation(
  $: EngineInterface,
  sid: string,
  args: Args,
  now: number,
): Promise<ToolCallResult> {
  const block = await runningBlock($, sid);
  if (!block) return deny('No learning block running: observation not saved.');
  const category = text(args, 'category');
  if (category === undefined || !(CATEGORIES as readonly string[]).includes(category)) {
    return deny(`category must be one of ${CATEGORIES.join(', ')}.`);
  }
  const concept = text(args, 'concept');
  if (concept === undefined) return deny('concept is missing.');
  const evidence = filterText(truncate(text(args, 'evidence') ?? '', EVIDENCE_MAX));
  const note = text(args, 'note');
  await appendText(
    $,
    block.logPath,
    jsonLine({
      type: 'observation',
      ts: new Date(now).toISOString(),
      topic: block.topic,
      blockId: block.blockId,
      stage: block.stage,
      category,
      concept,
      evidence,
      ...(note === undefined ? {} : { note: filterText(note) }),
    }),
  );
  return ok;
}

/** `learn_progress`: sets the stage, the goal or a concept and appends the concept to the chain. */
export async function recordProgress(
  $: EngineInterface,
  sid: string,
  args: Args,
  now: number,
): Promise<ToolCallResult> {
  const block = await runningBlock($, sid);
  if (!block) return deny('No learning block running: progress not saved.');
  const stage = text(args, 'stage');
  const goal = text(args, 'goal');
  const concept = text(args, 'concept');
  const buildsOn = text(args, 'builds_on') ?? null;
  const type = text(args, 'type');
  if (type !== undefined && !isLearningType(type)) {
    return deny('type must be 1 to 30 lowercase letters, digits or hyphens.');
  }
  if (type !== undefined) await setTopicType($, block.storageDir, block.slug, type, block.lang);
  await patchBlock($, sid, (current) => ({
    ...current,
    stage: stage ?? current.stage,
    goal: goal ?? current.goal,
    learningType: type ?? current.learningType,
    chain:
      concept === undefined
        ? current.chain
        : [...current.chain, { concept, builds_on: buildsOn }],
  }));
  await appendText(
    $,
    block.logPath,
    jsonLine({
      type: 'progress',
      ts: new Date(now).toISOString(),
      topic: block.topic,
      blockId: block.blockId,
      ...(stage === undefined ? {} : { stage }),
      ...(goal === undefined ? {} : { goal }),
      ...(concept === undefined ? {} : { concept, builds_on: buildsOn }),
    }),
  );
  return ok;
}
