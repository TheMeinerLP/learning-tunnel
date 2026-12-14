import type { EngineInterface } from 'claude-code';

import { DEFAULT_MINUTES, clampMinutes } from './model';
import { PARKING_TEMPLATE, PROFILE_TEMPLATE, RULES_TEMPLATE } from './templates';
import { storageFile } from './storage';

export type Settings = {
  storageDir: string;
  language: 'en' | 'de';
  analysisModel: string;
  blockMinutes: number;
};

export type Env = { HOME?: string; LC_ALL?: string; LC_MESSAGES?: string; LANG?: string };

const DEFAULT_ANALYSIS_MODEL = 'haiku';

function textOf(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

/** `~/x` becomes `<home>/x`. Without a home folder the path stays as it is. */
function expandHome(path: string, home: string | undefined): string {
  if (home === undefined || home === '') return path;
  if (path === '~') return home;
  return path.startsWith('~/') ? `${home}${path.slice(1)}` : path;
}

/**
 * The settings from the plugin options. Empty or missing values take their defaults;
 * the block length is clamped to 5 to 240 minutes. `language` is `en` unless `de` is set
 * explicitly (locale and Claude Code detection come in a later step).
 */
export function resolveSettings(
  options: Record<string, unknown>,
  env: Env,
  claudeLanguage: string | undefined,
): Settings {
  const home = env.HOME;
  const configured = expandHome(textOf(options.storageDir, ''), home);
  const storageDir =
    configured !== '' ? configured : home ? `${home}/.learning-tunnel` : '.learning-tunnel';
  const raw = options.blockMinutes;
  const minutes =
    typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
  return {
    storageDir,
    language: textOf(options.language, 'auto') === 'de' ? 'de' : 'en',
    analysisModel: textOf(options.analysisModel, DEFAULT_ANALYSIS_MODEL) || DEFAULT_ANALYSIS_MODEL,
    blockMinutes: clampMinutes(Number.isFinite(minutes) ? minutes : DEFAULT_MINUTES),
  };
}

/** The settings of the mod as the engine holds them: the plugin options and the environment. */
export async function loadSettings(
  $: EngineInterface,
  options: Record<string, unknown>,
): Promise<Settings> {
  const env: Env = { HOME: await $.env.get('HOME') };
  return resolveSettings(options, env, undefined);
}

/**
 * Writes the default files that are missing. A file that exists is never touched:
 * the write is conditional on the file being absent (version 0).
 */
export async function seedStorage($: EngineInterface, settings: Settings): Promise<void> {
  const defaults: [string, string][] = [
    [storageFile.rules(settings.storageDir), RULES_TEMPLATE],
    [storageFile.profile(settings.storageDir), PROFILE_TEMPLATE],
    [storageFile.parking(settings.storageDir), PARKING_TEMPLATE],
  ];
  for (const [path, text] of defaults) {
    await $.fs.write(path, text, { ifVersion: 0 });
  }
}
