import type { EngineInterface } from 'claude-code';

/** Absolute paths inside the storage directory. */
export const storageFile = {
  profile: (dir: string): string => `${dir}/profile.md`,
  rules: (dir: string): string => `${dir}/rules.md`,
  topic: (dir: string, slug: string): string => `${dir}/topics/${slug}.md`,
  parking: (dir: string): string => `${dir}/parking.md`,
  log: (dir: string, day: string, slug: string): string => `${dir}/logs/${day} ${slug}.jsonl`,
  report: (dir: string, stamp: string, slug: string): string => `${dir}/reports/${stamp} ${slug}.md`,
  lock: (dir: string): string => `${dir}/.analysis.lock`,
};

/** Reads a file as text, or `null` if it does not exist. */
export async function readText($: EngineInterface, path: string): Promise<string | null> {
  if (!(await $.fs.exists(path))) return null;
  return $.fs.read(path);
}

const MAX_TRIES = 5;

/**
 * Appends text to a file. The file is read, extended and written only if it is
 * unchanged since the read (version-checked). On a version conflict it is read
 * again and written again.
 */
export async function appendText($: EngineInterface, path: string, addition: string): Promise<void> {
  for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
    const exists = await $.fs.exists(path);
    const version = exists ? (await $.fs.stat(path)).version : 0;
    const current = exists ? await $.fs.read(path) : '';
    const separator = current === '' || current.endsWith('\n') ? '' : '\n';
    const next = `${current}${separator}${addition}`;
    if (version === undefined) {
      await $.fs.write(path, next);
      return;
    }
    const { isSet } = await $.fs.write(path, next, { ifVersion: version });
    if (isSet) return;
  }
  throw new Error(`${path}: writing gave up after ${MAX_TRIES} attempts.`);
}
