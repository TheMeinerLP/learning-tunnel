import type { EngineInterface } from 'claude-code';

import type { Lang } from '../types';
import { DEFAULT_MINUTES, clampMinutes } from './model';
import { LEGACY_RULES, detectLanguage, strings } from './i18n';
import { storageFile, updateText } from './storage';

export type Settings = {
  storageDir: string;
  language: Lang;
  analysisModel: string;
  blockMinutes: number;
  /** The name on the profile card; empty means none. */
  profileName: string;
};

export type Env = { HOME?: string; LC_ALL?: string; LC_MESSAGES?: string; LANG?: string };

const DEFAULT_ANALYSIS_MODEL = 'haiku';

function textOf(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

/** `~/x` becomes `<home>/x`. Without a home folder the path stays as it is. */
export function expandHome(path: string, home: string | undefined): string {
  if (home === undefined || home === '') return path;
  if (path === '~') return home;
  return path.startsWith('~/') ? `${home}${path.slice(1)}` : path;
}

/**
 * The settings from the plugin options. Empty or missing values take their defaults;
 * the block length is clamped to 5 to 240 minutes. The language is `en` or `de`:
 * an explicit setting wins, `auto` takes Claude Code's language, then the locale.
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
    language: detectLanguage(textOf(options.language, 'auto'), claudeLanguage, env),
    analysisModel: textOf(options.analysisModel, DEFAULT_ANALYSIS_MODEL) || DEFAULT_ANALYSIS_MODEL,
    blockMinutes: clampMinutes(Number.isFinite(minutes) ? minutes : DEFAULT_MINUTES),
    profileName: textOf(options.profileName, ''),
  };
}

/** The settings of the mod as the engine holds them: the plugin options, the environment and Claude Code's language. */
export async function loadSettings(
  $: EngineInterface,
  options: Record<string, unknown>,
): Promise<Settings> {
  const env: Env = {
    HOME: await $.env.get('HOME'),
    LC_ALL: await $.env.get('LC_ALL'),
    LC_MESSAGES: await $.env.get('LC_MESSAGES'),
    LANG: await $.env.get('LANG'),
  };
  const claude = await $.settings.read({ key: 'language' }).catch(() => undefined);
  return resolveSettings(options, env, typeof claude === 'string' ? claude : undefined);
}

/**
 * Writes the default files that are missing. A file that exists is never touched:
 * the write is conditional on the file being absent (version 0).
 */
export async function seedStorage($: EngineInterface, settings: Settings): Promise<void> {
  const t = strings(settings.language);
  const defaults: [string, string][] = [
    [storageFile.rules(settings.storageDir), t.rulesTemplate],
    [storageFile.profile(settings.storageDir), t.profileTemplate],
    [storageFile.parking(settings.storageDir), t.parkingTemplate],
  ];
  for (const [path, text] of defaults) {
    await $.fs.write(path, text, { ifVersion: 0 });
  }
  // A v1.0 rules file that was never edited is replaced by the v1.1 default. Any other content stays.
  await updateText($, storageFile.rules(settings.storageDir), (current) =>
    current !== null && (current === LEGACY_RULES.en || current === LEGACY_RULES.de) ? t.rulesTemplate : null,
  );
}
