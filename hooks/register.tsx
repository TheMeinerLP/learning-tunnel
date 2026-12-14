import type { Register } from 'claude-code';

import {
  CATEGORIES,
  COMPILER_ALIAS,
  CONTEXT_SECTION,
  PANE,
  composeText,
  exitRitual,
  isFirstBlock,
  paneLines,
  parkTexts,
  parseCommand,
  slugify,
  startReply,
  statusText,
} from './model';
import { strings } from './i18n';
import { readText, setTopicType, storageFile } from './storage';
import { finishBlock, loadBlock, patchBlock, resumeSession, runningBlock, startBlock } from './block';
import { recordAnalysis, resumePendingAnalyses } from './analysis';
import { loadSettings } from './settings';
import { logPrompt, parkEntries } from './prompts';
import { recordObservation, recordProgress, recordReviewCall } from './tools';
import { REVIEW_KINDS } from './reviews';
import { compareCards, writeCard } from './profile-io';
import { barLines, compareReply, profileReply } from './profile-text';

const OBSERVE_DESCRIPTION =
  'Records what you observed in the learner\'s last answer. Call after every answer.';
const PROGRESS_DESCRIPTION =
  'Sets the stage or the goal of the learning block and appends a new concept to the concept chain. Call only when something changes.';
const REVIEW_DESCRIPTION =
  'Adds an item to the review queue of the topic (action add, kind: fact, term, vocab, misconception or procedure; due tomorrow), or records a recall for an item that is due (action result, recalled true or false). Use the item text exactly as it was added.';
const BARS = { plugin: 'learning-tunnel', key: 'bars' } as const;

export const register: Register = (on, options) => {
  on('session.start', async ($, e, next) => {
    const settings = await loadSettings($, options);
    await $.command.register({
      name: 'learn',
      description: strings(settings.language).commandDescription,
      argumentHint: '<topic> [minutes] | stop | profile | compare <path>',
    });
    await $.tool.register({
      name: 'learn_observe',
      description: OBSERVE_DESCRIPTION,
      isDeferred: false,
      inputSchema: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: [...CATEGORIES, COMPILER_ALIAS] },
          concept: { type: 'string' },
          evidence: { type: 'string', maxLength: 200 },
          kind: { type: 'string', description: 'Names the kind of mistake, e.g. compiler, sign, particle.' },
          note: { type: 'string' },
        },
        required: ['category', 'concept', 'evidence'],
      },
    });
    await $.tool.register({
      name: 'learn_progress',
      description: PROGRESS_DESCRIPTION,
      isDeferred: false,
      inputSchema: {
        type: 'object',
        properties: {
          stage: { type: 'string' },
          concept: { type: 'string' },
          builds_on: { type: 'string' },
          goal: { type: 'string' },
          type: { type: 'string', description: 'Learning type of the topic: code, concept, language, method, math, or a custom slug (a-z, 0-9, -, max 30).' },
        },
      },
    });
    await $.tool.register({
      name: 'learn_review',
      description: REVIEW_DESCRIPTION,
      isDeferred: false,
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['add', 'result'] },
          item: { type: 'string' },
          kind: { type: 'string', enum: [...REVIEW_KINDS] },
          recalled: { type: 'boolean' },
          confidence: {
            type: 'integer',
            minimum: 1,
            maximum: 5,
            description: 'How sure the learner is, 1 to 5, asked before the answer is revealed. Only with action result.',
          },
        },
        required: ['action', 'item'],
      },
    });
    await resumeSession($, await $.session.id(), settings);
    return next(e);
  });

  on('command.run', { command: 'learn' }, async ($, e) => {
    const sid = await $.session.id();
    const settings = await loadSettings($, options);
    const command = parseCommand(e.args, settings.blockMinutes);
    const t = strings(settings.language);
    if (command.kind === 'usage') return { text: t.usage };
    if (command.kind === 'profile') {
      const card = await writeCard($, settings);
      await $.ui.open({ id: PANE, title: t.paneTitle });
      return { text: profileReply(card, storageFile.cardSvg(settings.storageDir), settings.language) };
    }
    if (command.kind === 'compare') {
      const outcome = await compareCards($, settings, command.path, await $.env.get('HOME'));
      return { text: compareReply(outcome, settings.language) };
    }

    const running = await runningBlock($, sid);
    if (command.kind === 'stop') {
      if (!running) return { text: t.noBlockRunning };
      const endedEarly = (await $.clock.now()) < running.endsAt;
      await finishBlock($, sid, settings, endedEarly);
      return { text: t.blockEndedReply };
    }
    if (command.kind === 'status') {
      if (!running) return { text: t.usage };
      await $.ui.open({ id: PANE, title: t.paneTitle });
      return { text: statusText(running, await $.clock.now()) };
    }
    if (running) {
      return { text: statusText(running, await $.clock.now()) };
    }
    await resumePendingAnalyses($, sid, settings);
    if (command.type !== null) await setTopicType($, settings.storageDir, slugify(command.topic), command.type, settings.language);
    const block = await startBlock($, sid, command.topic, command.minutes, settings);
    const profile = await readText($, storageFile.profile(settings.storageDir));
    await $.ui.open({ id: PANE, title: t.paneTitle });
    return { text: startReply(block, command.minutes, isFirstBlock(profile)) };
  });

  on('prompt.submit', async ($, e, next) => {
    if (e.command !== undefined) return next(e);
    const sid = await $.session.id();
    const settings = await loadSettings($, options);
    await resumePendingAnalyses($, sid, settings).catch(() => undefined);
    const block = await loadBlock($, sid);
    if (block === undefined) return next(e);
    const now = await $.clock.now();

    const parked = parkTexts(e.text);
    if (parked !== null) {
      await parkEntries($, sid, block, parked, now);
      return { drop: 'parked' };
    }

    let current = block;
    if (!current.isEnded && now >= current.endsAt) {
      current = (await finishBlock($, sid, settings)) ?? current;
    }
    if (!current.isEnded) await logPrompt($, sid, current, e.text, now);

    if (!current.pendingExitRitual) return next(e);
    await patchBlock($, sid, (latest) => ({ ...latest, pendingExitRitual: false }));
    return next({ ...e, context: [...(e.context ?? []), exitRitual(current)] });
  }).catch((_, e, next) => next(e));

  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e);
    const block = await runningBlock($, await $.session.id());
    if (block === undefined) return composed;
    return {
      sections: [
        ...composed.sections,
        { id: CONTEXT_SECTION, text: composeText(block), scope: 'session' },
      ],
    };
  });

  on('tool.call', { tool: 'mcp__learning-tunnel__learn_observe' }, async ($, e) => {
    const args = e as unknown as Record<string, unknown>;
    return recordObservation($, await $.session.id(), args, await $.clock.now());
  }).catch(() => ({ deny: 'learning-tunnel: observation could not be saved.' }));

  on('tool.call', { tool: 'mcp__learning-tunnel__learn_progress' }, async ($, e) => {
    const args = e as unknown as Record<string, unknown>;
    return recordProgress($, await $.session.id(), args, await $.clock.now());
  }).catch(() => ({ deny: 'learning-tunnel: progress could not be saved.' }));

  on('tool.call', { tool: 'mcp__learning-tunnel__learn_review' }, async ($, e) => {
    const args = e as unknown as Record<string, unknown>;
    return recordReviewCall($, await $.session.id(), args, await $.clock.now());
  }).catch(() => ({ deny: 'learning-tunnel: review could not be saved.' }));

  on('turn.complete', async ($, e, next) => {
    if (e.agentId !== undefined) {
      const recorded = await recordAnalysis($, await $.session.id(), e.agentId, e.answer);
      // The card is a by-product of the analysis: a failed write must not undo or hide the recorded analysis.
      if (recorded) await writeCard($, await loadSettings($, options)).catch(() => undefined);
    }
    return next(e);
  });

  on('ui.render', { component: 'Pane', requestId: 'tunnel' }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e);
    const { value } = await $.state.get({ plugin: 'learning-tunnel', key: 'view' } as const);
    const settings = await loadSettings($, options);
    const { value: bars } = await $.state.get(BARS);
    const barRows = bars === undefined || bars === null ? [] : ['', ...barLines(bars, settings.language)];
    const lines = [...paneLines(value ?? null, await $.clock.now(), settings.language), ...barRows];
    return (
      <Box flexDirection="column">
        {lines.map((line) => (
          <Text>{line}</Text>
        ))}
      </Box>
    );
  });
};
