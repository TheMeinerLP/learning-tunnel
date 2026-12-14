import { expect, test } from 'claude-code/testing';

import { resolveSettings } from '../hooks/settings';
import { STORAGE, arrange, composeSections, defaultFiles, learn, startSession, type Files } from './fixtures';

// F.I.R.S.T.: the settings are pure values; the seeding runs on the in-memory file system of fixtures.ts.
const OPTIONS = { storageDir: STORAGE };
const PROFILE_PATH = `${STORAGE}/profile.md`;
const RULES_PATH = `${STORAGE}/rules.md`;
const PARKING_PATH = `${STORAGE}/parking.md`;

test('the storage directory defaults to learning-tunnel in the home folder', () => {
  const settings = resolveSettings({}, { HOME: '/home/u' }, undefined);

  expect(settings.storageDir).toBe('/home/u/.learning-tunnel');
});

test('a tilde in the storage directory expands to the home folder', () => {
  const settings = resolveSettings({ storageDir: '~/notes/tunnel' }, { HOME: '/home/u' }, undefined);

  expect(settings.storageDir).toBe('/home/u/notes/tunnel');
});

test('the block length is clamped to five to 240 minutes', () => {
  expect(resolveSettings({ blockMinutes: 1000 }, {}, undefined).blockMinutes).toBe(240);
  expect(resolveSettings({ blockMinutes: 1 }, {}, undefined).blockMinutes).toBe(5);
  expect(resolveSettings({}, {}, undefined).blockMinutes).toBe(45);
});

test('seeding creates only the missing files and never overwrites the profile', { options: OPTIONS }, async ($, on) => {
  const files: Files = new Map([[PROFILE_PATH, { text: 'mine', version: 1 }]]);
  const { files: stored } = arrange(on, files);
  await startSession($);

  await learn($, 'rust 5');

  expect(stored.get(PROFILE_PATH)?.text).toBe('mine');
  expect(stored.has(RULES_PATH)).toBe(true);
  expect(stored.has(PARKING_PATH)).toBe(true);
});

test('the seeded profile carries the summary markers', { options: OPTIONS }, async ($, on) => {
  const { files: stored } = arrange(on, new Map());
  await startSession($);

  await learn($, 'rust 5');

  const profile = stored.get(PROFILE_PATH)?.text ?? '';
  expect(profile).toContain('<!-- summary:start -->');
  expect(profile).toContain('<!-- summary:end -->');
});

test('the rules file content is part of the tutor section', { options: OPTIONS }, async ($, on) => {
  const files: Files = defaultFiles();
  files.set(RULES_PATH, { text: 'Custom rule: explain with a kitchen analogy.', version: 1 });
  arrange(on, files);
  await startSession($);
  await learn($, 'rust 5');

  const composed = await composeSections($);

  expect(composed.sections[0]?.text).toContain('Custom rule: explain with a kitchen analogy.');
});

test('a profile without summary markers gives an empty summary and the block still runs', { options: OPTIONS }, async ($, on) => {
  const files: Files = defaultFiles();
  files.set(PROFILE_PATH, { text: 'mine', version: 1 });
  const { files: stored } = arrange(on, files);
  await startSession($);

  const started = await learn($, 'rust 5');
  const composed = await composeSections($);

  expect(started.text).toContain('Learning block "rust"');
  expect(composed.sections[0]?.text).toContain('(no summary yet)');
  expect(stored.get(PROFILE_PATH)?.text).toBe('mine');
});

test('the start command uses the block length from the settings', { options: { storageDir: STORAGE, blockMinutes: 30 } }, async ($, on) => {
  arrange(on);
  await startSession($);

  const started = await learn($, 'rust');

  expect(started.text).toContain('runs 30 min');
});
