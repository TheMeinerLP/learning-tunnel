import { expect, test } from 'claude-code/testing';

import { detectLanguage, strings } from '../hooks/i18n';
import { STORAGE, arrange, defaultFiles, learn, startSession, type Files } from './fixtures';

// F.I.R.S.T.: the language rules are pure functions; the mod tests run on the in-memory fixtures.
const OPTIONS = { storageDir: STORAGE };
const PROFILE_PATH = `${STORAGE}/profile.md`;
const EMPTY_PROFILE = ['---', 'type: note', '---', '', '<!-- summary:start -->', '<!-- summary:end -->', ''].join('\n');

const BRIEF = {
  blockId: 'rust-1',
  topic: 'rust',
  from: '2026-12-14 10:00',
  to: '2026-12-14 10:45',
  day: '2026-12-14',
  learningType: 'code',
  files: {
    log: `${STORAGE}/logs/2026-12-14 rust.jsonl`,
    profile: PROFILE_PATH,
    topic: `${STORAGE}/topics/rust.md`,
    earlier: [],
    report: `${STORAGE}/reports/2026-12-14 rust.md`,
    reviews: `${STORAGE}/topics/rust.reviews.json`,
  },
};

test('auto_uses_claude_language_when_given', () => {
  expect(detectLanguage('auto', 'german', {})).toBe('de');
  expect(detectLanguage('auto', 'de', {})).toBe('de');
  expect(detectLanguage('auto', 'deutsch', {})).toBe('de');
  expect(detectLanguage('auto', 'English', {})).toBe('en');
});

test('auto_falls_back_to_locale', () => {
  expect(detectLanguage('auto', undefined, { LANG: 'de_DE.UTF-8' })).toBe('de');
});

test('auto_defaults_to_english', () => {
  expect(detectLanguage('auto', undefined, { LANG: 'C.UTF-8' })).toBe('en');
});

test('explicit_setting_wins', () => {
  expect(detectLanguage('en', 'german', { LANG: 'de_DE.UTF-8' })).toBe('en');
  expect(detectLanguage('de', undefined, { LANG: 'C.UTF-8' })).toBe('de');
});

test('both_tables_have_every_key', () => {
  expect(Object.keys(strings('de')).sort()).toEqual(Object.keys(strings('en')).sort());
});

test('analysis_brief_groups_by_learning_type_in_german', () => {
  const brief = strings('de').analysisBrief(BRIEF);
  expect(brief).toContain('Lernart dieses Blocks: code.');
  expect(brief).toContain('Gruppiere „Was wirkt“ und „Wiederkehrende Probleme“ nach Lernart');
  expect(brief).toContain('Bearbeite die Wiederholungsdatei nie');
});

test('analysis_brief_says_write_in_learner_language', () => {
  expect(strings('en').analysisBrief(BRIEF)).toContain("Write in the language of the learner's prompts.");
  expect(strings('de').analysisBrief(BRIEF)).toContain('Schreibe in der Sprache der Prompts des Lernenden.');
});

test('first_block_adds_about_me_line', { options: OPTIONS }, async ($, on) => {
  const files: Files = new Map([[PROFILE_PATH, { text: EMPTY_PROFILE, version: 1 }]]);
  arrange(on, files);
  await startSession($);

  const started = await learn($, 'rust 5');

  expect(started.text).toContain(strings('en').firstBlockLine);
});

test('a known learner gets no about me line', { options: OPTIONS }, async ($, on) => {
  arrange(on, defaultFiles());
  await startSession($);

  const started = await learn($, 'rust 5');

  expect(started.text).not.toContain(strings('en').firstBlockLine);
});

test('the claude code language setting is used when the setting is auto', { options: OPTIONS }, async ($, on) => {
  arrange(on, defaultFiles(), { claudeLanguage: 'German' });
  await startSession($);

  const started = await learn($, 'rust 5');

  expect(started.text).toContain('Musik an');
});

test('a german learner on a c locale gets an english ui and a german-speaking analysis', { options: OPTIONS }, async ($, on) => {
  const { seen } = arrange(on, defaultFiles(), { env: { LANG: 'C.UTF-8' } });
  await startSession($);
  const started = await learn($, 'rust 5');
  await learn($, 'stop');

  expect(started.text).toContain('Music on');
  expect(seen.spawns[0]?.prompt).toContain("Write in the language of the learner's prompts.");
});
