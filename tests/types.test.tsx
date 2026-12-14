import { expect, test } from 'claude-code/testing';

import { parseCommand } from '../hooks/model';
import { LEGACY_RULES, strings } from '../hooks/i18n';
import { STORAGE, arrange, composeSections, defaultFiles, learn, startSession, type Files } from './fixtures';

// F.I.R.S.T.: the parsing and the templates are pure values; the file effects run on the in-memory
// file system of fixtures.ts. Every test builds its own files and store, and nothing waits.
const OPTIONS = { storageDir: STORAGE };
const RULES_PATH = `${STORAGE}/rules.md`;
const TOPIC_PATH = `${STORAGE}/topics/rust.md`;
const TOPIC_RULES_PATH = `${STORAGE}/topics/rust.rules.md`;

test('parses_topic_minutes_type_in_any_order', () => {
  expect(parseCommand('japanese language 30')).toEqual({
    kind: 'start',
    topic: 'japanese',
    minutes: 30,
    type: 'language',
  });
  expect(parseCommand('30 japanese language')).toEqual({
    kind: 'start',
    topic: 'japanese',
    minutes: 30,
    type: 'language',
  });
  // The minutes are a number, not a type: without a type word the type stays unknown.
  expect(parseCommand('30 japanese')).toEqual({ kind: 'start', topic: 'japanese', minutes: 30, type: null });
});

test('type_is_null_when_not_given', () => {
  expect(parseCommand('rust 30')).toEqual({ kind: 'start', topic: 'rust', minutes: 30, type: null });
  expect(parseCommand('rust')).toEqual({ kind: 'start', topic: 'rust', minutes: 45, type: null });
});

test('a_type_word_alone_is_a_topic', () => {
  expect(parseCommand('code')).toEqual({ kind: 'start', topic: 'code', minutes: 45, type: null });
});

test('start_reply_asks_for_type_when_unknown', { options: OPTIONS }, async ($, on) => {
  arrange(on);
  await startSession($);

  const started = await learn($, 'rust 45');

  expect(started.text).toContain(strings('en').typeQuestion);
});

test('start_reply_is_silent_about_type_when_given', { options: OPTIONS }, async ($, on) => {
  arrange(on);
  await startSession($);

  const started = await learn($, 'rust code 45');

  expect(started.text).not.toContain(strings('en').typeQuestion);
});

test('progress_type_writes_frontmatter_and_seeds_topic_rules', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');

  const answer = await $.tool.call({
    tool: 'mcp__learning-tunnel__learn_progress',
    type: 'code',
  } as never);

  expect(answer.deny).toBeUndefined();
  // MCP tool results must be text: an object fails the engine's output schema.
  expect(typeof answer.result).toBe('string');
  expect(files.get(TOPIC_PATH)?.text).toContain('learning_type: code');
  expect(files.get(TOPIC_RULES_PATH)?.text).toBe(strings('en').typeRules.code);
});

test('frontmatter_added_without_losing_body', { options: OPTIONS }, async ($, on) => {
  const files: Files = defaultFiles();
  files.set(TOPIC_PATH, { text: 'Notes from my own reading.\n- ownership\n', version: 1 });
  arrange(on, files);
  await startSession($);
  await learn($, 'rust 45');

  await $.tool.call({ tool: 'mcp__learning-tunnel__learn_progress', type: 'math' } as never);

  expect(files.get(TOPIC_PATH)?.text).toBe(
    '---\nlearning_type: math\n---\n\nNotes from my own reading.\n- ownership\n',
  );
});

test('topic_rules_never_overwritten', { options: OPTIONS }, async ($, on) => {
  const files: Files = defaultFiles();
  files.set(TOPIC_RULES_PATH, { text: 'My own rules.', version: 1 });
  arrange(on, files);
  await startSession($);
  await learn($, 'rust 45');

  await $.tool.call({ tool: 'mcp__learning-tunnel__learn_progress', type: 'code' } as never);

  expect(files.get(TOPIC_RULES_PATH)?.text).toBe('My own rules.');
});

test('context_contains_global_and_topic_rules', { options: OPTIONS }, async ($, on) => {
  const files: Files = defaultFiles();
  files.set(TOPIC_RULES_PATH, { text: 'Topic rule: name every kanji once.', version: 1 });
  arrange(on, files);
  await startSession($);
  await learn($, 'rust 45');

  const composed = await composeSections($);

  const text = composed.sections[0]?.text ?? '';
  expect(text).toContain(strings('en').rulesTemplate.trim());
  expect(text).toContain('Topic rule: name every kanji once.');
});

test('unedited_v10_rules_migrated_en', { options: OPTIONS }, async ($, on) => {
  const files: Files = defaultFiles();
  files.set(RULES_PATH, { text: LEGACY_RULES.en, version: 1 });
  arrange(on, files);
  await startSession($);

  await learn($, 'rust 5');

  expect(files.get(RULES_PATH)?.text).toBe(strings('en').rulesTemplate);
});

test('unedited_v10_rules_migrated_de', { options: { storageDir: STORAGE, language: 'de' } }, async ($, on) => {
  const files: Files = defaultFiles();
  files.set(RULES_PATH, { text: LEGACY_RULES.de, version: 1 });
  arrange(on, files);
  await startSession($);

  await learn($, 'rust 5');

  expect(files.get(RULES_PATH)?.text).toBe(strings('de').rulesTemplate);
});

test('edited_rules_left_alone', { options: OPTIONS }, async ($, on) => {
  // One extra newline makes the file differ from the v1.0 default: the check is byte for byte.
  const edited = `${LEGACY_RULES.en}\n`;
  const files: Files = defaultFiles();
  files.set(RULES_PATH, { text: edited, version: 1 });
  arrange(on, files);
  await startSession($);

  await learn($, 'rust 5');

  expect(files.get(RULES_PATH)?.text).toBe(edited);
});

test('type_prefix_parses_custom_type', () => {
  expect(parseCommand('harmonielehre 30 type:music-theory')).toEqual({
    kind: 'start',
    topic: 'harmonielehre',
    minutes: 30,
    type: 'music-theory',
  });
  // A word that is neither a number nor a type word stays part of the topic.
  expect(parseCommand('harmonielehre music 30')).toEqual({
    kind: 'start',
    topic: 'harmonielehre music',
    minutes: 30,
    type: null,
  });
});

test('custom_type_seeds_generic_rules', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');

  const answer = await $.tool.call({
    tool: 'mcp__learning-tunnel__learn_progress',
    type: 'music-theory',
  } as never);

  expect(answer.deny).toBeUndefined();
  expect(typeof answer.result).toBe('string');
  expect(files.get(TOPIC_PATH)?.text).toContain('learning_type: music-theory');
  expect(files.get(TOPIC_RULES_PATH)?.text).toBe(strings('en').customTypeRules);
});

test('invalid_type_refused', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on);
  await startSession($);
  await learn($, 'rust 45');

  const answer = await $.tool.call({
    tool: 'mcp__learning-tunnel__learn_progress',
    type: 'Music Theory!',
  } as never);

  expect(answer.deny).toContain('type');
  expect(files.get(TOPIC_PATH)?.text).not.toContain('learning_type');
  expect(files.has(TOPIC_RULES_PATH)).toBe(false);
});
