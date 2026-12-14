import { expect, test } from 'claude-code/testing';

import { AXIS_IDS, buildCard, computeAxes, parseLogLines, type Axes, type LogEntry, type ProfileCard } from '../hooks/profile';
import { radarSvg } from '../hooks/radar';
import type { ReviewFile } from '../types';
import { NOW, SESSION, STORAGE, arrange, learn, startSession } from './fixtures';

// F.I.R.S.T.: every test builds its own hand-made entries and reviews; the axes are pure functions,
// so no file system, clock or real time is involved. The card-writing test runs on the in-memory fixtures.
// Block i starts at noon UTC on 2026-12-01 plus i days, so block dates and review dates never depend on the time zone.
const DAY_MS = 24 * 3600_000;
const FIRST = Date.UTC(2026, 11, 1, 12, 0);
const TODAY = '2026-12-14';
const BLOCK_KEY = `learning-tunnel:block:${SESSION}`;
const CARD = `${STORAGE}/profile-card.json`;
const CARD_SVG = `${STORAGE}/profile-card.svg`;
const FIVE_MINUTES = 5 * 60_000;

const idOf = (i: number): string => `rust-${FIRST + i * DAY_MS}`;

function blockLine(i: number, actualMinutes: number, extra: Record<string, unknown> = {}): LogEntry {
  return {
    type: 'block',
    blockId: idOf(i),
    topic: 'Ownership rules',
    learningType: 'code',
    plannedMinutes: 60,
    actualMinutes,
    endedEarly: false,
    ...extra,
  } as LogEntry;
}

function obs(i: number, category: string, extra: Record<string, unknown> = {}): LogEntry {
  return {
    type: 'observation',
    blockId: idOf(i),
    ts: '2026-12-01T12:00:00.000Z',
    topic: 'Ownership rules',
    stage: '',
    category,
    concept: 'borrowing',
    evidence: 'quote XYZ',
    ...extra,
  } as LogEntry;
}

/** One review item per result, with a single history entry each. */
function reviewsOf(results: { date: string; recalled: boolean; confidence?: number }[]): ReviewFile {
  return {
    items: results.map((result, index) => ({
      item: `fact ${index}`,
      kind: 'fact',
      intervalDays: 1,
      due: '2026-12-20',
      history: [{ date: result.date, recalled: result.recalled, ...(result.confidence === undefined ? {} : { confidence: result.confidence }) }],
    })),
  };
}

/** `count` observations of one category, all in block `i`. */
const many = (i: number, category: string, count: number): LogEntry[] => Array.from({ length: count }, () => obs(i, category));

function allAxes(score: number | null, n = 10): Axes {
  return Object.fromEntries(AXIS_IDS.map((id) => [id, { score, n }])) as Axes;
}

function cardWith(axes: Axes): ProfileCard {
  return { ...buildCard([], [], null, NOW), axes };
}

test('retention_is_recalled_share', () => {
  const entries = [blockLine(0, 60)];
  const reviews = [reviewsOf([
    { date: '2026-12-05', recalled: true },
    { date: '2026-12-05', recalled: true },
    { date: '2026-12-06', recalled: true },
    { date: '2026-12-06', recalled: true },
    { date: '2026-12-07', recalled: false },
    { date: '2026-12-07', recalled: false },
  ])];

  expect(computeAxes(entries, reviews, 10, TODAY).retention).toEqual({ score: 67, n: 6 });
});

test('focus_is_drift_rate_per_hour', () => {
  // Two hours, three drifts: 1.5 per hour, so 100 × (1 − 1.5 ÷ 10) = 85.
  const entries = [blockLine(0, 60), blockLine(1, 60), obs(0, 'drifted'), obs(1, 'drifted'), obs(1, 'drifted')];

  expect(computeAxes(entries, [], 10, TODAY).focus).toEqual({ score: 85, n: 2 });
});

test('accuracy_is_understood_share', () => {
  // 6 understood of 6 + 1 mistake + 1 misconception = 8 observations: 75.
  const entries = [blockLine(0, 60), ...many(0, 'understood', 6), obs(0, 'mistake', { kind: 'sign' }), obs(0, 'misconception')];

  expect(computeAxes(entries, [], 10, TODAY).accuracy).toEqual({ score: 75, n: 8 });
});

test('curiosity_is_why_questions_per_hour', () => {
  // One hour, three why-questions: 3 × 20 = 60.
  const entries = [blockLine(0, 60), ...many(0, 'why-question', 3)];

  expect(computeAxes(entries, [], 10, TODAY).curiosity).toEqual({ score: 60, n: 1 });
});

test('curiosity_is_capped_at_100', () => {
  const entries = [blockLine(0, 60), ...many(0, 'why-question', 9)];

  expect(computeAxes(entries, [], 10, TODAY).curiosity.score).toBe(100);
});

test('transfer_is_succeeded_share', () => {
  // 2 succeeded of 3 attempts: 66.67, rounded to 67.
  const entries = [blockLine(0, 60), ...many(0, 'transfer-succeeded', 2), obs(0, 'transfer-failed')];

  expect(computeAxes(entries, [], 10, TODAY).transfer).toEqual({ score: 67, n: 3 });
});

test('analogy_is_landed_share', () => {
  // 3 landed of 4 analogies: 75.
  const entries = [blockLine(0, 60), ...many(0, 'analogy-landed', 3), obs(0, 'analogy-missed')];

  expect(computeAxes(entries, [], 10, TODAY).analogy).toEqual({ score: 75, n: 4 });
});

test('focus_counts_parked_from_block_line', () => {
  // Two hours, three thoughts: one drift, and two parked thoughts on the first block line only.
  // The second block line has no parked field (a v1.1 line) and counts 0: 3 per 2 hours is 1.5 per hour, so 100 × (1 − 1.5 ÷ 10) = 85.
  const entries = [blockLine(0, 60, { parked: 2 }), blockLine(1, 60), obs(1, 'drifted')];

  expect(computeAxes(entries, [], 10, TODAY).focus).toEqual({ score: 85, n: 2 });
});

test('persistence_is_recovery_and_blocks_not_early', () => {
  // Frustration recovered in one of two blocks: 50 × 0.5 = 25. Two of three blocks not ended early: 50 × 2/3 = 33.3.
  const entries = [
    blockLine(0, 60),
    obs(0, 'frustrated'),
    obs(0, 'understood'),
    blockLine(1, 60),
    obs(1, 'frustrated'),
    blockLine(2, 20, { endedEarly: true }),
  ];

  expect(computeAxes(entries, [], 10, TODAY).persistence).toEqual({ score: 58, n: 3 });
});

test('calibration_is_brier_of_rated_recalls', () => {
  // Squared errors: 0, 0, 0.25, 0.25, 1. Mean 0.3, so 100 × 0.7 = 70.
  const entries = [blockLine(0, 60)];
  const reviews = [reviewsOf([
    { date: '2026-12-05', recalled: true, confidence: 5 },
    { date: '2026-12-05', recalled: false, confidence: 1 },
    { date: '2026-12-06', recalled: true, confidence: 3 },
    { date: '2026-12-06', recalled: false, confidence: 3 },
    { date: '2026-12-07', recalled: false, confidence: 5 },
  ])];

  expect(computeAxes(entries, reviews, 10, TODAY).calibration).toEqual({ score: 70, n: 5 });
});

test('calibration_uses_rated_recalls_only', () => {
  const entries = [blockLine(0, 60)];
  const reviews = [reviewsOf([
    { date: '2026-12-05', recalled: true, confidence: 5 },
    { date: '2026-12-05', recalled: false, confidence: 1 },
    { date: '2026-12-06', recalled: true, confidence: 3 },
    { date: '2026-12-06', recalled: false, confidence: 3 },
    { date: '2026-12-07', recalled: false, confidence: 5 },
    { date: '2026-12-07', recalled: true },
    { date: '2026-12-07', recalled: true },
    { date: '2026-12-07', recalled: false },
  ])];

  const axes = computeAxes(entries, reviews, 10, TODAY);

  expect(axes.calibration).toEqual({ score: 70, n: 5 });
  expect(axes.retention.n).toBe(8);
});

test('axis_below_min_n_is_null', () => {
  // One block with no observations and no reviews: only focus and curiosity have their minimum (one hour).
  const axes = computeAxes([blockLine(0, 60)], [], 10, TODAY);

  expect(axes.retention).toEqual({ score: null, n: 0 });
  expect(axes.accuracy).toEqual({ score: null, n: 0 });
  expect(axes.transfer).toEqual({ score: null, n: 0 });
  expect(axes.analogy).toEqual({ score: null, n: 0 });
  expect(axes.persistence).toEqual({ score: null, n: 1 });
  expect(axes.calibration).toEqual({ score: null, n: 0 });
  expect(axes.focus).toEqual({ score: 100, n: 1 });
});

test('single_block_profile_renders', () => {
  // The learner's first block, one short observation: most axes are null, nothing divides by zero, the card and the chart still come out.
  const card = buildCard([blockLine(0, 5), obs(0, 'understood')], [], null, NOW);
  const svg = radarSvg([card], 'en');

  expect(Object.values(card.axes).every((axis) => axis.score === null || Number.isFinite(axis.score))).toBe(true);
  expect(svg).not.toMatch(/NaN|Infinity/);
  expect(svg).toContain('Retention');
});

test('malformed_and_v10_lines_tolerated', () => {
  const text = [
    JSON.stringify(blockLine(0, 60)),
    'not json {',
    '',
    '[1, 2]',
    '{"type":"observation","blockId":7}',
    '{"type":"prompt","blockId":"rust-1","text":"a v1.0 prompt without features"}',
  ].join('\n');

  const entries = parseLogLines(text);

  expect(entries.map((entry) => entry.type)).toEqual(['block', 'prompt']);
  expect(() => computeAxes(entries, [], 10, TODAY)).not.toThrow();
  expect(computeAxes(entries, [], 10, TODAY).focus).toEqual({ score: 100, n: 1 });
});

test('window_takes_last_10_blocks', () => {
  // Twelve one-hour blocks, listed newest first. The two oldest carry ten drifts; they lie outside the window.
  const blocks = Array.from({ length: 12 }, (_, i) => blockLine(i, 60));
  const drifts = [0, 1].flatMap((i) => many(i, 'drifted', 5));
  const entries = [...blocks.reverse(), ...drifts];

  expect(computeAxes(entries, [], 10, TODAY).focus).toEqual({ score: 100, n: 10 });
  expect(buildCard(entries, [], null, NOW).window.blocks).toBe(10);
});

test('by_type_axes_present', () => {
  const entries = [
    blockLine(0, 60),
    blockLine(1, 60),
    blockLine(2, 60, { learningType: 'language' }),
    blockLine(3, 60, { learningType: null }),
  ];

  const card = buildCard(entries, [], null, NOW);

  expect(Object.keys(card.byType).sort()).toEqual(['code', 'language']);
  expect(card.byType.code?.axes.focus).toEqual({ score: 100, n: 2 });
  expect(card.byType.language?.axes.focus).toEqual({ score: 100, n: 1 });
});

test('card_contains_no_prompt_text_or_topics', () => {
  const entries = [
    blockLine(0, 60),
    obs(0, 'mistake', { kind: 'compiler' }),
    {
      type: 'prompt',
      blockId: idOf(0),
      ts: '2026-12-01T12:01:00.000Z',
      topic: 'Ownership rules',
      text: 'SECRET PROMPT TEXT about ownership',
      length: 33,
    } as LogEntry,
  ];

  const serialized = JSON.stringify(buildCard(entries, [], 'Mira', NOW));

  expect(serialized).not.toContain('SECRET PROMPT');
  expect(serialized).not.toContain('Ownership rules');
  expect(serialized).not.toContain('quote XYZ');
  expect(serialized).toContain('compiler');
});

test('profile_name_empty_is_null', () => {
  expect(buildCard([], [], '  ', NOW).name).toBeNull();
  expect(buildCard([], [], 'Mira', NOW).name).toBe('Mira');
});

test('svg_has_8_axes_polygon_and_gap_for_null', () => {
  const svg = radarSvg([cardWith(allAxes(70))], 'en');

  expect(svg.match(/class="spoke"/g)?.length).toBe(8);
  expect(svg.match(/<polygon class="card0"/g)?.length).toBe(1);
  for (const label of ['Retention', 'Focus', 'Accuracy', 'Curiosity', 'Transfer', 'Analogy response', 'Persistence', 'Calibration']) {
    expect(svg).toContain(label);
  }
});

test('svg_gap_for_null_axis_breaks_the_shape', () => {
  const svg = radarSvg([cardWith({ ...allAxes(70), retention: { score: null, n: 0 } })], 'en');

  expect(svg).not.toContain('<polygon class="card0"');
  expect(svg).toContain('<polyline class="run0"');
  expect(svg).toContain('–');
});

test('full_card_polygon_has_fill', () => {
  const svg = radarSvg([cardWith(allAxes(70))], 'en');
  const opacity = /\.card0\{[^}]*fill-opacity:([\d.]+)/.exec(svg)?.[1];

  expect(svg).toMatch(/<polygon class="card0" points="[^"]+"\/>/);
  expect(opacity, 'the card rule sets a fill opacity').toBeDefined();
  expect(Number(opacity)).toBeGreaterThanOrEqual(0.15);
  expect(Number(opacity)).toBeLessThanOrEqual(0.2);
  expect(svg).toMatch(/\.card0\{[^}]*stroke:/);
});

test('incomplete_card_has_open_segments_without_fill', () => {
  const svg = radarSvg([cardWith({ ...allAxes(70), focus: { score: null, n: 0 } })], 'en');

  expect(svg).not.toContain('<polygon class="card0"');
  expect(svg).toMatch(/<polyline class="run0" points="[^"]+"\/>/);
  expect(svg).toMatch(/\.run0\{fill:none/);
});

test('svg_labels_follow_language', () => {
  const svg = radarSvg([cardWith(allAxes(50))], 'de');

  expect(svg).toContain('Genauigkeit');
  expect(svg).toContain('Analogie-Reaktion');
  expect(svg).toContain('Kalibrierung');
});

test('card_written_after_analysis', { options: { storageDir: STORAGE } }, async ($, on) => {
  const { files, store, clock } = arrange(on);
  await startSession($);
  await learn($, 'rust 5');
  await clock.advance(FIVE_MINUTES);
  // The kit assigns no agent ids: the engine would have given the started agent this one.
  store.set(BLOCK_KEY, { ...(store.get(BLOCK_KEY) as object), agentId: 'agent-1' });

  await $.turn.complete({
    answer: 'Analysis of the block.',
    durationMs: 1000,
    isAborted: false,
    reason: 'answer',
    turnId: 'turn-1',
    agentId: 'agent-1',
  } as never);

  expect(JSON.parse(files.get(CARD)?.text ?? 'null')).toMatchObject({ schema: 'learning-tunnel/profile', formulaVersion: 1 });
  expect(files.get(CARD_SVG)?.text ?? '').toContain('<svg');
});
