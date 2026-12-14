import type { On } from 'claude-code';
import { expect, mock, test } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

import { isSecretLike, parkTexts, parseCommand, dayOf, stampOf } from '../hooks/model';

// F.I.R.S.T.: every test gets a fresh in-memory file system and store and a
// mocked clock. Nothing reads or writes a real directory, nothing waits for real time.
const STORAGE = '/virtual/learning-tunnel';
const OPTIONS = { storageDir: STORAGE };
const NOW = Date.UTC(2026, 11, 14, 10, 0);
const DAY = dayOf(NOW);
const SESSION = 'sess-1';
const LOG = `${STORAGE}/logs/${DAY} rust.jsonl`;
const PARKING = `${STORAGE}/parking.md`;

const PROFILE = [
  '---',
  'type: note',
  '---',
  '',
  '<!-- summary:start -->',
  '- Learns by doing.',
  '<!-- summary:end -->',
  '',
].join('\n');

const TOPIC = [
  '---',
  'type: note',
  '---',
  '',
  '<!-- summary:start -->',
  '- No block has run yet.',
  '<!-- summary:end -->',
  '',
].join('\n');

type Stored = { text: string; version: number };
type Files = Map<string, Stored>;
type Store = Map<string, unknown>;

type Seen = {
  toasts: string[];
  spawns: { model?: string; prompt: string }[];
  passed: { text: string; context: readonly string[] }[];
};

/** A file system in memory, under the mod: serves fs.* from a map. */
function memoryFs(on: On, files: Files): void {
  let version = 0;
  on('fs.exists', (_, e) => ({ value: files.has(e.path) }));
  on('fs.read', (_, e) => {
    const file = files.get(e.path);
    if (file === undefined) throw new Error(`no such file: ${e.path}`);
    return { value: file.text };
  });
  on('fs.stat', (_, e) => {
    const file = files.get(e.path);
    if (file === undefined) throw new Error(`no such file: ${e.path}`);
    return {
      value: { kind: 'file', size: file.text.length, mtimeMs: 0, isLink: false, version: file.version },
    };
  });
  on('fs.write', (_, e) => {
    const current = files.get(e.path)?.version ?? 0;
    if (e.ifVersion !== undefined && e.ifVersion !== current) {
      return { value: { isSet: false, version: current } };
    }
    version += 1;
    files.set(e.path, { text: e.text, version });
    return e.ifVersion === undefined ? { value: undefined } : { value: { isSet: true, version } };
  });
}

/** A store in memory, under the mod: JSON copies, as the real store returns them. */
function memoryStore(on: On, store: Store): void {
  on('store.get', (_, e) => ({ value: store.get(e.key) ?? null }));
  on('store.set', (_, e) => {
    store.set(e.key, JSON.parse(JSON.stringify(e.value)) as unknown);
    return { value: undefined };
  });
}

/** Sets up the world under the mod and returns the fixtures. */
function arrange(on: On, files: Files = defaultFiles()) {
  const clock = mock.clock(on, { now: NOW });
  const store: Store = new Map();
  memoryStore(on, store);
  memoryFs(on, files);
  const seen: Seen = { toasts: [], spawns: [], passed: [] };
  on('session.start', (_, e) => ({ cwd: e.cwd }));
  on('session.id', () => ({ value: SESSION }));
  on('command.register', () => ({ value: { command: 'learn' } }));
  on('tool.register', (_, e) => ({ value: { tool: `mcp__learning-tunnel__${e.name}` } }));
  on('ui.open', () => ({ value: { isPlaced: true } }));
  on('ui.status', () => ({ value: undefined }));
  on('ui.toast', (_, e) => {
    seen.toasts.push(e.text);
    return { value: undefined };
  });
  on('agent.spawn', (_, e) => {
    seen.spawns.push({ model: e.model, prompt: e.prompt });
    return { model: 'haiku' };
  });
  on('prompt.submit', (_, e) => {
    seen.passed.push({ text: e.text, context: e.context ?? [] });
    return { text: e.text, context: e.context };
  });
  on('prompt.compose', () => ({ sections: [] }));
  return { seen, clock, files, store };
}

function defaultFiles(): Files {
  return new Map<string, Stored>([
    [`${STORAGE}/profile.md`, { text: PROFILE, version: 1 }],
    [`${STORAGE}/topics/rust.md`, { text: TOPIC, version: 1 }],
  ]);
}

function logLines(files: Files, path: string): Record<string, unknown>[] {
  const text = files.get(path)?.text ?? '';
  return text
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

async function startSession($: Engine): Promise<void> {
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true });
}

/** A typed prompt, as the user sends it. */
function typed($: Engine, text: string) {
  return $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } });
}

/** A `/learn` call, as the terminal reports it. */
function learn($: Engine, args: string) {
  return $.command.run({
    command: 'learn',
    args,
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 120 },
  });
}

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
  expect(parseCommand('rust 30')).toEqual({ kind: 'start', topic: 'rust', minutes: 30 });
  expect(parseCommand('rust')).toEqual({ kind: 'start', topic: 'rust', minutes: 45 });
  expect(parseCommand('Architecture Hexagonal 2')).toEqual({
    kind: 'start',
    topic: 'Architecture Hexagonal',
    minutes: 5,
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
