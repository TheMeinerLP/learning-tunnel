import { expect, test, type Engine } from 'claude-code/testing';

import { parseCommand } from '../hooks/model';
import { AXIS_IDS, FORMULA_VERSION, PROFILE_SCHEMA, SCHEMA_VERSION } from '../hooks/profile';
import { arrange, defaultFiles, learn, startSession, STORAGE, type Files } from './fixtures';

/** The reply text of `/learn <args>`. */
async function replyOf($: Engine, args: string): Promise<string> {
  return (await learn($, args)).text ?? '';
}

// F.I.R.S.T.: every test builds its own in-memory files (no real paths, no clock reads, no waits).
// Block logs are hand-made, so the axis values are known: focus 100, curiosity 60, accuracy 100,
// transfer 100 and analogy 100 for the learner that writes the cards; the other card scores
// focus 70, curiosity 60, accuracy 40, transfer 90 and no analogy.
const BLOCK = `rust-${Date.UTC(2026, 11, 1, 12, 0)}`;
const LOG = `${STORAGE}/logs/2026-12-01 rust.jsonl`;
const CARD = `${STORAGE}/profile-card.json`;
const CARD_SVG = `${STORAGE}/profile-card.svg`;
const COMPARE_SVG = `${STORAGE}/profile-compare.svg`;
const OPTIONS = { storageDir: STORAGE };

const DE_OPTIONS = { storageDir: STORAGE, language: 'de', profileName: 'Mira' };

const observation = (category: string) => ({
  type: 'observation',
  blockId: BLOCK,
  ts: '2026-12-01T12:00:00.000Z',
  topic: 'rust',
  stage: '',
  category,
  concept: 'borrowing',
  evidence: 'quote',
});

/** One hour of learning with 3 why-questions, 8 understood, 3 transfers and 3 landed analogies. */
function ownFiles(): Files {
  const files = defaultFiles();
  const lines = [
    { type: 'block', blockId: BLOCK, topic: 'rust', learningType: 'code', plannedMinutes: 60, actualMinutes: 60, endedEarly: false },
    ...Array.from({ length: 3 }, () => observation('why-question')),
    ...Array.from({ length: 8 }, () => observation('understood')),
    ...Array.from({ length: 3 }, () => observation('transfer-succeeded')),
    ...Array.from({ length: 3 }, () => observation('analogy-landed')),
  ];
  files.set(LOG, { text: `${lines.map((line) => JSON.stringify(line)).join('\n')}\n`, version: 1 });
  return files;
}

/** A card as another learner would export it. Axes not given are null with n 0. */
function cardJson(
  axes: Partial<Record<(typeof AXIS_IDS)[number], number | null>>,
  extra: Record<string, unknown> = {},
): string {
  const full = Object.fromEntries(
    AXIS_IDS.map((id) => {
      const score = axes[id] ?? null;
      return [id, { score, n: score === null ? 0 : 10 }];
    }),
  );
  return JSON.stringify({
    schema: PROFILE_SCHEMA,
    schemaVersion: SCHEMA_VERSION,
    formulaVersion: FORMULA_VERSION,
    name: 'Ben',
    generated: '2026-12-10T09:00:00Z',
    window: { blocks: 10, hours: 6 },
    axes: full,
    byType: {},
    mistakeKinds: {},
    ...extra,
  });
}

const OTHER_AXES = { focus: 70, curiosity: 60, accuracy: 40, transfer: 90 };

function withFile(files: Files, path: string, text: string): Files {
  files.set(path, { text, version: 1 });
  return files;
}

test('profile_command_writes_card_and_replies_table', { options: OPTIONS }, async ($, on) => {
  const { files } = arrange(on, ownFiles());
  await startSession($);

  const reply = await replyOf($, 'profile');

  expect(reply).toContain('| Focus | 100 | 1 |');
  expect(reply).toContain('| Accuracy | 100 | 8 |');
  expect(reply).toContain('| Retention | – | 0 |');
  expect(JSON.parse(files.get(CARD)?.text ?? 'null')).toMatchObject({ schema: PROFILE_SCHEMA, formulaVersion: FORMULA_VERSION });
  expect(files.get(CARD_SVG)?.text ?? '').toContain('<svg');
});

test('compare_writes_overlay_and_names_top3_differences', { options: OPTIONS }, async ($, on) => {
  const files = withFile(ownFiles(), `${STORAGE}/other.json`, cardJson(OTHER_AXES));
  arrange(on, files);
  await startSession($);

  const reply = await replyOf($, 'compare other.json');
  const differences = reply.split('\n').filter((line) => line.startsWith('- '));

  expect(differences).toEqual([
    '- Accuracy: 100 | 40 (Δ 60)',
    '- Focus: 100 | 70 (Δ 30)',
    '- Transfer: 100 | 90 (Δ 10)',
  ]);
  const svg = files.get(COMPARE_SVG)?.text ?? '';
  expect(svg).toMatch(/class="(run|dot)0 tone0"/);
  expect(svg).toMatch(/class="(run|dot)1 tone1"/);
  expect(svg).toContain('100 | 40');
  expect(svg).toContain('Learner A');
  expect(svg).toContain('Ben');
});

test('compare_refuses_other_formula_version', { options: OPTIONS }, async ($, on) => {
  const files = withFile(ownFiles(), `${STORAGE}/other.json`, cardJson(OTHER_AXES, { formulaVersion: 2 }));
  arrange(on, files);
  await startSession($);

  const reply = await replyOf($, 'compare other.json');

  expect(reply).toMatch(/formula/i);
  expect(reply).toContain('2');
  expect(files.has(COMPARE_SVG), 'no overlay is written for a refused card').toBe(false);
});

test('compare_works_across_languages', { options: DE_OPTIONS }, async ($, on) => {
  // The German learner compares with a card whose ids are language-neutral: the same axes, names in its own language.
  const files = withFile(ownFiles(), `${STORAGE}/other.json`, cardJson(OTHER_AXES));
  arrange(on, files);
  await startSession($);

  const reply = await replyOf($, 'compare other.json');
  const svg = files.get(COMPARE_SVG)?.text ?? '';

  expect(reply).not.toMatch(/nicht vergleichbar|cannot be compared/i);
  expect(svg).toContain('Behalten');
  expect(svg).toContain('Analogie-Reaktion');
  expect(svg).toContain('Mira');
  expect(svg).toContain('Ben');
});

test('cockpit_shows_eight_bars_with_dash_for_null', { options: OPTIONS }, async ($, on) => {
  arrange(on, ownFiles());
  await startSession($);
  await replyOf($, 'profile');

  const pane = await $.ui.mount({ plugin: 'learning-tunnel', surface: 'terminal', component: 'Pane', props: {}, requestId: 'tunnel' } as never);
  const texts = (await pane.findAll({ type: 'Text' })).map((element) => element.text);
  const bars = texts.filter((text) => /[▇░]/.test(text));

  expect(bars).toHaveLength(8);
  expect(bars.find((text) => text.startsWith('Focus'))).toMatch(/▇{10} 100$/);
  expect(bars.find((text) => text.startsWith('Retention'))).toMatch(/░{10} –$/);
});

test('compare_refuses_unreadable_file', { options: OPTIONS }, async ($, on) => {
  const files = ownFiles();
  arrange(on, files);
  await startSession($);

  const reply = await replyOf($, 'compare missing.json');

  expect(reply).toContain('missing.json');
  expect(files.has(COMPARE_SVG)).toBe(false);
});

test('compare_refuses_foreign_schema_and_other_major_version', { options: OPTIONS }, async ($, on) => {
  const files = ownFiles();
  withFile(files, `${STORAGE}/foreign.json`, JSON.stringify({ schema: 'something/else', axes: {} }));
  withFile(files, `${STORAGE}/major.json`, cardJson(OTHER_AXES, { schemaVersion: 2 }));
  arrange(on, files);
  await startSession($);

  const foreign = await replyOf($, 'compare foreign.json');
  const major = await replyOf($, 'compare major.json');

  expect(foreign).toMatch(/not a learning profile card/i);
  expect(major).toMatch(/schema/i);
  expect(files.has(COMPARE_SVG)).toBe(false);
});

test('compare_resolves_home_and_relative_paths', { options: OPTIONS }, async ($, on) => {
  const files = withFile(ownFiles(), '/home/mira/cards/ben.json', cardJson(OTHER_AXES));
  arrange(on, files, { env: { HOME: '/home/mira' } });
  await startSession($);

  await learn($, 'compare ~/cards/ben.json');

  expect(files.has(COMPARE_SVG)).toBe(true);
});

test('profile_and_compare_are_reserved_words', () => {
  expect(parseCommand('profile')).toEqual({ kind: 'profile' });
  expect(parseCommand('compare other.json')).toEqual({ kind: 'compare', path: 'other.json' });
  expect(parseCommand('compare my cards/ben.json')).toEqual({ kind: 'compare', path: 'my cards/ben.json' });
  expect(parseCommand('compare')).toEqual({ kind: 'usage' });
});
