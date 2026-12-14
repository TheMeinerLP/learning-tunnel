import type { EngineInterface, ToolCallResult } from 'claude-code';

import { COMPILER_ALIAS, CATEGORIES, EVIDENCE_MAX, KIND_MAX, dayOf, filterText, isLearningType, jsonLine, truncate } from './model';
import { patchBlock, runningBlock } from './block';
import { strings } from './i18n';
import { REVIEW_KINDS, addReview, recordReview, type ReviewReply } from './reviews';
import type { ReviewItem } from '../types';
import { appendText, setTopicType, storageFile } from './storage';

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
  const given = text(args, 'category');
  // The old compiler category is accepted and stored as a mistake of kind compiler.
  const alias = given === COMPILER_ALIAS;
  const category = alias ? 'mistake' : given;
  if (category === undefined || !(CATEGORIES as readonly string[]).includes(category)) {
    return deny(`category must be one of ${CATEGORIES.join(', ')}, or ${COMPILER_ALIAS}.`);
  }
  const concept = text(args, 'concept');
  if (concept === undefined) return deny('concept is missing.');
  const evidence = filterText(truncate(text(args, 'evidence') ?? '', EVIDENCE_MAX));
  const note = text(args, 'note');
  const kind = alias ? 'compiler' : truncate(text(args, 'kind') ?? '', KIND_MAX);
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
      ...(kind === '' ? {} : { kind }),
      ...(note === undefined ? {} : { note: filterText(note) }),
    }),
  );
  return ok;
}

/** `learn_review`: adds an item to the topic's review queue, or records a recall for one. */
export async function recordReviewCall(
  $: EngineInterface,
  sid: string,
  args: Args,
  now: number,
): Promise<ToolCallResult> {
  const block = await runningBlock($, sid);
  if (!block) return deny(strings('en').reviewRefusal.noBlock);
  const t = strings(block.lang);
  const action = text(args, 'action');
  const item = text(args, 'item');
  if (action !== 'add' && action !== 'result') return deny(t.reviewRefusal.actionInvalid);
  if (item === undefined) return deny(t.reviewRefusal.itemMissing);
  const path = storageFile.reviews(block.storageDir, block.slug);
  const today = dayOf(now);
  let reply: ReviewReply;
  if (action === 'add') {
    const kind = text(args, 'kind') ?? '';
    if (!(REVIEW_KINDS as readonly string[]).includes(kind)) return deny(t.reviewRefusal.kindInvalid);
    reply = await addReview($, path, block.lang, item, kind as ReviewItem['kind'], today);
  } else {
    if (typeof args.recalled !== 'boolean') return deny(t.reviewRefusal.recalledInvalid);
    let confidence: number | undefined;
    if (args.confidence !== undefined && args.confidence !== null) {
      const value = args.confidence;
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 5) {
        return deny(t.reviewRefusal.confidenceInvalid);
      }
      confidence = value;
    }
    reply = await recordReview($, path, block.lang, item, args.recalled, today, confidence);
  }
  if ('refusal' in reply) return deny(reply.refusal);
  const reviewsDue = reply.file.items.filter((entry) => entry.due <= today).length;
  await patchBlock($, sid, (current) => ({ ...current, reviewsDue }));
  return { result: reply.answer };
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
