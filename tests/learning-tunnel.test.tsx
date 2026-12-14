import { expect, test } from 'claude-code/testing';

import { isSecretLike, parkTexts, parseCommand, dayOf, stampOf } from '../hooks/model';
import { STORAGE, NOW, SESSION, arrange, learn, logLines, startSession, typed } from './fixtures';

// F.I.R.S.T.: every test gets a fresh in-memory file system and store and a
// mocked clock (see fixtures.ts). Nothing reads or writes a real directory, nothing waits for real time.
const OPTIONS = { storageDir: STORAGE };
const DAY = dayOf(NOW);
const LOG = `${STORAGE}/logs/${DAY} rust.jsonl`;
const PARKING = `${STORAGE}/parking.md`;

test('a park line is dropped and appended to the parking lot', { options: OPTIONS }, async ($, on) => {
  const { seen, files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');

  const result = await typed($, 'park: Pay rent\npark: Check taxes');

  expect(result.drop).toBe('parked');
  expect(seen.passed).toHaveLength(0);
  const parking = files.get(PARKING)?.text ?? '';
  expect(parking).toContain(`- ${stampOf(NOW)} (rust) Pay rent\n`);
  expect(parking).toContain(`- ${stampOf(NOW)} (rust) Check taxes\n`);
  expect(seen.toasts).toContain('parked');
});

test('a normal prompt is logged as a JSON line and passed on unchanged', { options: OPTIONS }, async ($, on) => {
  const { seen, files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');

  const result = await typed($, 'What is ownership?');

  expect(result.text).toBe('What is ownership?');
  expect(seen.passed.map((p) => p.text)).toEqual(['What is ownership?']);
  expect(logLines(files, LOG).find((entry) => entry.type === 'prompt')).toMatchObject({
    type: 'prompt',
    topic: 'rust',
    stage: '',
    text: 'What is ownership?',
    length: 18,
    secondsSincePrevious: 0,
  });
});

test('without a block a park line passes through and nothing is written', { options: OPTIONS }, async ($, on) => {
  const { seen, files } = arrange(on);
  await startSession($);

  const result = await typed($, 'park: not parked');

  expect(result.text).toBe('park: not parked');
  expect(seen.passed.map((p) => p.text)).toEqual(['park: not parked']);
  expect(files.has(PARKING)).toBe(false);
  expect(files.has(LOG)).toBe(false);
  const composed = await $.prompt.compose({
    model: 'test-model',
    promptModel: 'test-model',
    surfaces: ['terminal'],
    tools: [],
    outputStyle: null,
    traits: [],
  });
  expect(composed.sections).toHaveLength(0);
});

test('learn_observe appends a JSON line to the block log', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');

  const answer = await $.tool.call({
    tool: 'mcp__learning-tunnel__learn_observe',
    category: 'understood',
    concept: 'ownership',
    evidence: 'I compared it with the borrow checker.',
  } as never);

  expect(answer.deny).toBeUndefined();
  // MCP tool results must be text: an object fails the engine's output schema.
  expect(typeof answer.result).toBe('string');
  expect(logLines(files, LOG).find((entry) => entry.type === 'observation')).toMatchObject({
    type: 'observation',
    category: 'understood',
    concept: 'ownership',
    evidence: 'I compared it with the borrow checker.',
  });
});

test('learn_observe without a block is refused', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on);
  await startSession($);

  const answer = await $.tool.call({
    tool: 'mcp__learning-tunnel__learn_observe',
    category: 'flow',
    concept: 'ownership',
    evidence: 'whatever',
  } as never);

  expect(answer.deny).toContain('No learning block running');
  expect(files.has(LOG)).toBe(false);
});

test('the end of the block sets the pending exit ritual and spawns the analysis agent', { options: OPTIONS }, async ($, on) => {
  const { seen, clock, store } = arrange(on);
  await startSession($);
  await learn($, 'rust 5');

  await clock.advance(5 * 60_000);

  expect(seen.toasts).toContain('Block ended');
  expect(seen.spawns).toHaveLength(1);
  expect(seen.spawns[0]?.model).toBe('haiku');
  expect(seen.spawns[0]?.prompt).toContain(LOG);
  expect(store.get(`learning-tunnel:block:${SESSION}`)).toMatchObject({
    isEnded: true,
    pendingExitRitual: true,
    analysis: 'pending',
  });

  await typed($, 'Okay, go on');

  expect(seen.passed[0]?.context.join('\n')).toContain('where you start next time');
  expect(store.get(`learning-tunnel:block:${SESSION}`)).toMatchObject({
    pendingExitRitual: false,
  });
});

test('a secret-looking prompt is logged as [filtered]', { options: OPTIONS }, async ($, on) => {
  const { seen, files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');

  await typed($, 'My token is ghp_abcdefghijklmnop1234, please check');

  expect(seen.passed).toHaveLength(1);
  expect(logLines(files, LOG).find((entry) => entry.type === 'prompt')).toMatchObject({
    text: '[filtered]',
  });
});

test('the start command answers with the park ritual', { options: OPTIONS }, async ($, on) => {
  arrange(on);
  await startSession($);

  const started = await learn($, 'rust 45');

  expect(started.text).toContain('Music on. Clear your head');
  expect(started.text).toContain('Then the goal of this block in one sentence.');
});

test('learn_progress sets the stage and extends the concept chain', { options: OPTIONS }, async ($, on) => {
  const { files, store } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');

  const answer = await $.tool.call({
    tool: 'mcp__learning-tunnel__learn_progress',
    stage: 'Ownership',
    concept: 'ownership',
    builds_on: 'struct',
  } as never);

  expect(answer.deny).toBeUndefined();
  expect(typeof answer.result).toBe('string');
  expect(store.get(`learning-tunnel:block:${SESSION}`)).toMatchObject({
    stage: 'Ownership',
    chain: [{ concept: 'ownership', builds_on: 'struct' }],
  });
  expect(logLines(files, LOG).find((entry) => entry.type === 'progress')).toMatchObject({
    type: 'progress',
    stage: 'Ownership',
    concept: 'ownership',
    builds_on: 'struct',
  });
});

test('an active block adds the tutor section with the profile and the rules', { options: OPTIONS }, async ($, on) => {
  arrange(on);
  await startSession($);
  await learn($, 'rust 45');

  const composed = await $.prompt.compose({
    model: 'test-model',
    promptModel: 'test-model',
    surfaces: ['terminal'],
    tools: [],
    outputStyle: null,
    traits: [],
  });

  expect(composed.sections).toHaveLength(1);
  const [section] = composed.sections;
  expect(section?.id).toBe('learning-tunnel:tunnel');
  expect(section?.scope).toBe('session');
  expect(section?.text).toContain('Learns by doing.');
  expect(section?.text).toContain('No block has run yet.');
  expect(section?.text).toContain('learn_observe');
  expect(section?.text).toContain('learn_progress');
});

test('the command reads minutes and stop from its arguments', () => {
  expect(parseCommand('rust 30')).toEqual({ kind: 'start', topic: 'rust', minutes: 30, type: null });
  expect(parseCommand('rust')).toEqual({ kind: 'start', topic: 'rust', minutes: 45, type: null });
  expect(parseCommand('Architecture Hexagonal 2')).toEqual({
    kind: 'start',
    topic: 'Architecture Hexagonal',
    minutes: 5,
    type: null,
  });
  expect(parseCommand('stop')).toEqual({ kind: 'stop' });
  expect(parseCommand('')).toEqual({ kind: 'status' });
});

test('a prompt that mixes park and plain lines is not a park prompt', () => {
  expect(parkTexts('park: Rent\nWhat is a borrow?')).toBeNull();
  expect(parkTexts('park: Rent\npark: Taxes')).toEqual(['Rent', 'Taxes']);
});

test('ordinary learning text is not taken for a secret', () => {
  expect(isSecretLike('How does the task scheduler in Tokio work?')).toBe(false);
  expect(isSecretLike('Ownership decides who owns a value.')).toBe(false);
  expect(isSecretLike('-----BEGIN RSA PRIVATE KEY-----')).toBe(true);
});
