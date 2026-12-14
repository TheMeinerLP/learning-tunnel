import type { On } from 'claude-code';
import { mock } from 'claude-code/testing';
import type { Engine } from 'claude-code/testing';

// Shared fixtures for the tests: an in-memory file system and store, a mocked clock,
// and the usual engine hooks. Nothing here reads or writes a real directory.

export const STORAGE = '/virtual/learning-tunnel';
export const NOW = Date.UTC(2026, 11, 14, 10, 0);
export const SESSION = 'sess-1';

export const PROFILE = [
  '---',
  'type: note',
  '---',
  '',
  '<!-- summary:start -->',
  '- Learns by doing.',
  '<!-- summary:end -->',
  '',
].join('\n');

export const TOPIC = [
  '---',
  'type: note',
  '---',
  '',
  '<!-- summary:start -->',
  '- No block has run yet.',
  '<!-- summary:end -->',
  '',
].join('\n');

export type Stored = { text: string; version: number };
export type Files = Map<string, Stored>;
export type Store = Map<string, unknown>;

export type Seen = {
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
  on('fs.remove', (_, e) => {
    const current = files.get(e.path)?.version ?? 0;
    if (e.ifVersion !== undefined && e.ifVersion !== current) {
      return { value: { isDeleted: false, version: current } };
    }
    files.delete(e.path);
    return e.ifVersion === undefined ? { value: undefined } : { value: { isDeleted: true, version: 0 } };
  });
  /** Direct children of a folder, by the paths the files map holds. */
  on('fs.list', (_, e) => {
    const prefix = `${e.path}/`;
    const names = [...files.keys()]
      .filter((path) => path.startsWith(prefix) && !path.slice(prefix.length).includes('/'))
      .map((path) => path.slice(prefix.length));
    return {
      value: names.map((name) => {
        const file = files.get(`${prefix}${name}`);
        return { name, kind: 'file', size: file?.text.length ?? 0, mtimeMs: 0, isLink: false };
      }),
    };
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

export function defaultFiles(): Files {
  return new Map<string, Stored>([
    [`${STORAGE}/profile.md`, { text: PROFILE, version: 1 }],
    [`${STORAGE}/topics/rust.md`, { text: TOPIC, version: 1 }],
  ]);
}

export type World = {
  /** Environment variables the mod may read, by name. */
  env?: Record<string, string>;
  /** The `language` key of Claude Code's settings, when set. */
  claudeLanguage?: string;
  /** When set, the analysis agent spawn is refused with this reason. */
  spawnDeny?: string;
};

/** Sets up the world under the mod and returns the fixtures. */
export function arrange(on: On, files: Files = defaultFiles(), world: World = {}) {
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
  on('env.get', (_, e) => ({ value: world.env?.[e.name] }));
  on('settings.read', () => ({
    value: world.claudeLanguage === undefined ? {} : { language: world.claudeLanguage },
  }));
  on('ui.toast', (_, e) => {
    seen.toasts.push(e.text);
    return { value: undefined };
  });
  // The kit has no agent to start, so a spawn is answered without an agent id (only the engine assigns one).
  on('agent.spawn', (_, e) => {
    seen.spawns.push({ model: e.model, prompt: e.prompt });
    if (world.spawnDeny !== undefined) return { deny: world.spawnDeny };
    return { model: e.model ?? 'haiku' };
  });
  on('prompt.submit', (_, e) => {
    seen.passed.push({ text: e.text, context: e.context ?? [] });
    return { text: e.text, context: e.context };
  });
  on('prompt.compose', () => ({ sections: [] }));
  on('turn.complete', (_, e) => ({ text: e.answer }));
  return { seen, clock, files, store };
}

export function logLines(files: Files, path: string): Record<string, unknown>[] {
  const text = files.get(path)?.text ?? '';
  return text
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

export async function startSession($: Engine): Promise<void> {
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true });
}

/** A typed prompt, as the user sends it. */
export function typed($: Engine, text: string) {
  return $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } });
}

/** A `/learn` call, as the terminal reports it. */
export function learn($: Engine, args: string) {
  return $.command.run({
    command: 'learn',
    args,
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 120 },
  });
}

/** The composed system-prompt sections of the session. */
export function composeSections($: Engine) {
  return $.prompt.compose({
    model: 'test-model',
    promptModel: 'test-model',
    surfaces: ['terminal'],
    tools: [],
    outputStyle: null,
    traits: [],
  });
}
