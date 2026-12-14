import type { LearningType, ReviewFile, ScoreBar } from '../types';
import { dayOf, isLearningType } from './model';

// The learning profile: eight axes computed by fixed formulas over the block logs and the reviews
// files. Pure: no file or clock access here (see profile-io.ts for the reads and writes).

export const AXIS_IDS = [
  'retention',
  'focus',
  'accuracy',
  'curiosity',
  'transfer',
  'analogy',
  'persistence',
  'calibration',
] as const;
export type AxisId = (typeof AXIS_IDS)[number];
export type Axis = { score: number | null; n: number };
export type Axes = Record<AxisId, Axis>;

export const FORMULA_VERSION = 1;
export const SCHEMA_VERSION = 1;
export const PROFILE_SCHEMA = 'learning-tunnel/profile';
/** The window: the last this many blocks by start time, across all topics. */
export const WINDOW_BLOCKS = 10;
/** The `today` used when none is given: no upper bound for the review dates. */
const NO_UPPER_DATE = '9999-12-31';

/** A parsed line of a block log. Only the keys every line has are checked; the rest is read defensively. */
export type LogEntry = Record<string, unknown> & { type: string; blockId: string };

/** The part of a card a learning type gets: the same axes, computed over that type's blocks only. */
export type TypeCard = { axes: Axes };

export type ProfileCard = {
  schema: typeof PROFILE_SCHEMA;
  schemaVersion: typeof SCHEMA_VERSION;
  formulaVersion: typeof FORMULA_VERSION;
  name: string | null;
  generated: string;
  window: { blocks: number; hours: number };
  axes: Axes;
  byType: Record<LearningType, TypeCard>;
  mistakeKinds: Record<string, number>;
};

/**
 * Parses the text of one or more log files. Lines that are not JSON objects, or lack a string
 * `type` or `blockId`, are skipped. Older lines without the newer fields parse as they are.
 */
export function parseLogLines(text: string): LogEntry[] {
  const entries: LogEntry[] = [];
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      continue;
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) continue;
    const entry = value as Record<string, unknown>;
    if (typeof entry.type !== 'string' || typeof entry.blockId !== 'string') continue;
    entries.push(entry as LogEntry);
  }
  return entries;
}

/** A block as the window sees it: from its block line. The start is the time suffix of its blockId. */
type BlockInfo = {
  blockId: string;
  start: number;
  minutes: number;
  endedEarly: boolean;
  /** Thoughts parked during the block. Block lines from before v1.2 have none: 0. */
  parked: number;
  learningType: LearningType | null;
};

const BLOCK_START = /-(\d+)$/;

/** The block of a `block` line, or `undefined` if the line is not one or its blockId carries no start time. */
function blockInfoOf(entry: LogEntry): BlockInfo | undefined {
  if (entry.type !== 'block') return undefined;
  const match = BLOCK_START.exec(entry.blockId);
  if (match === null) return undefined;
  const minutes = entry.actualMinutes;
  const type = entry.learningType;
  return {
    blockId: entry.blockId,
    start: Number(match[1]),
    minutes: typeof minutes === 'number' && Number.isFinite(minutes) && minutes > 0 ? minutes : 0,
    endedEarly: entry.endedEarly === true,
    parked: typeof entry.parked === 'number' && Number.isInteger(entry.parked) && entry.parked > 0 ? entry.parked : 0,
    learningType: typeof type === 'string' && isLearningType(type) ? type : null,
  };
}

/**
 * The entries and blocks the axes are computed from.
 * `fromDay` is the first block start date of the window; reviews are counted from that day on.
 */
type Scope = { blocks: BlockInfo[]; entries: LogEntry[]; fromDay: string | null };

/**
 * The window: the last `window` blocks by start time (each block counted once, by its first block line),
 * and only the entries of those blocks. Reviews are counted if their date falls between the first
 * block's start date and `today`, across all topics: a review is not tied to a block, so the dates
 * are the only link. A block that has not ended has no block line and is not part of the window.
 */
function windowScope(entries: readonly LogEntry[], window: number): Scope {
  const found = new Map<string, BlockInfo>();
  for (const entry of entries) {
    const info = blockInfoOf(entry);
    if (info !== undefined && !found.has(info.blockId)) found.set(info.blockId, info);
  }
  const blocks = [...found.values()].sort((a, b) => b.start - a.start).slice(0, Math.max(0, window));
  return scopeOf(entries, blocks);
}

function scopeOf(entries: readonly LogEntry[], blocks: BlockInfo[]): Scope {
  const ids = new Set(blocks.map((block) => block.blockId));
  const earliest = blocks.reduce<number | null>((min, block) => (min === null || block.start < min ? block.start : min), null);
  return {
    blocks,
    entries: entries.filter((entry) => ids.has(entry.blockId)),
    fromDay: earliest === null ? null : dayOf(earliest),
  };
}

/** The window restricted to the blocks of one learning type. The window's date range stays the same. */
function typeScope(entries: readonly LogEntry[], scope: Scope, type: LearningType): Scope {
  return { ...scopeOf(entries, scope.blocks.filter((block) => block.learningType === type)), fromDay: scope.fromDay };
}

type Result = { date: string; recalled: boolean; confidence: number | null };

/** The review results of the reviews files that fall within the window's date range. */
function reviewResults(reviews: readonly ReviewFile[], fromDay: string | null, today: string): Result[] {
  if (fromDay === null) return [];
  const results: Result[] = [];
  for (const file of reviews) {
    for (const item of file.items) {
      for (const entry of item.history) {
        if (typeof entry !== 'object' || entry === null) continue;
        const { date, recalled, confidence } = entry as Record<string, unknown>;
        if (typeof date !== 'string' || typeof recalled !== 'boolean') continue;
        if (date < fromDay || date > today) continue;
        const rated = typeof confidence === 'number' && Number.isInteger(confidence) && confidence >= 1 && confidence <= 5;
        results.push({ date, recalled, confidence: rated ? confidence : null });
      }
    }
  }
  return results;
}

/** An axis score, or `null` when the sample is below its minimum. Never divides by zero: the check comes first. */
const scoreIf = (enough: boolean, value: () => number): number | null => (enough ? Math.round(value()) : null);
const percent = (part: number, whole: number): number => (100 * part) / whole;
const round1 = (value: number): number => Math.round(value * 10) / 10;

function axesOf(scope: Scope, reviews: readonly ReviewFile[], today: string): Axes {
  const observations = scope.entries.filter((entry) => entry.type === 'observation');
  const count = (category: string): number => observations.filter((entry) => entry.category === category).length;
  const minutes = scope.blocks.reduce((sum, block) => sum + block.minutes, 0);
  const hours = minutes / 60;
  const results = reviewResults(reviews, scope.fromDay, today);

  // Retention: recalled ÷ all review results. Minimum 5 results.
  const recalled = results.filter((result) => result.recalled).length;
  const retention = { score: scoreIf(results.length >= 5, () => percent(recalled, results.length)), n: results.length };

  // Focus: (drifted + parked) per hour, 10 per hour costs everything. Minimum 1 hour.
  const parked = scope.blocks.reduce((sum, block) => sum + block.parked, 0);
  const distractions = count('drifted') + parked;
  const focusScore = scoreIf(hours >= 1, () => 100 * Math.max(0, 1 - distractions / hours / 10));
  const focus = { score: focusScore, n: round1(hours) };

  // Accuracy: understood ÷ (understood + mistake + misconception). Minimum 8 observations.
  const understood = count('understood');
  const wrong = count('mistake') + count('misconception');
  const accuracy = {
    score: scoreIf(understood + wrong >= 8, () => percent(understood, understood + wrong)),
    n: understood + wrong,
  };

  // Curiosity: why-questions per hour × 20, at most 100. Minimum 1 hour.
  const curiosity = {
    score: scoreIf(hours >= 1, () => Math.min(100, (count('why-question') / hours) * 20)),
    n: round1(hours),
  };

  // Transfer: transfer-succeeded ÷ (succeeded + failed). Minimum 3 attempts.
  const transferred = count('transfer-succeeded');
  const transferFailed = count('transfer-failed');
  const transfer = {
    score: scoreIf(transferred + transferFailed >= 3, () => percent(transferred, transferred + transferFailed)),
    n: transferred + transferFailed,
  };

  // Analogy response: analogy-landed ÷ (landed + missed). Minimum 3 analogies.
  const landed = count('analogy-landed');
  const missed = count('analogy-missed');
  const analogy = {
    score: scoreIf(landed + missed >= 3, () => percent(landed, landed + missed)),
    n: landed + missed,
  };

  // Persistence: 50 × share of frustrated observations followed in the same block by understood or flow,
  // plus 50 × share of blocks not ended early. With no frustration at all, the first share is 1: nothing to recover from.
  // Minimum 3 blocks.
  const recovery = frustrationRecovery(scope.entries);
  const notEarly = scope.blocks.filter((block) => !block.endedEarly).length;
  const persistence = {
    score: scoreIf(
      scope.blocks.length >= 3,
      () => 50 * recovery + 50 * (notEarly / scope.blocks.length),
    ),
    n: scope.blocks.length,
  };

  // Calibration: 100 × (1 − mean of ((confidence − 1) ÷ 4 − recalled)²), over the rated recalls only. Minimum 5.
  const rated = results.filter((result): result is Result & { confidence: number } => result.confidence !== null);
  const brier = rated.reduce((sum, result) => sum + ((result.confidence - 1) / 4 - (result.recalled ? 1 : 0)) ** 2, 0);
  const calibration = {
    score: scoreIf(rated.length >= 5, () => 100 * (1 - brier / rated.length)),
    n: rated.length,
  };

  return { retention, focus, accuracy, curiosity, transfer, analogy, persistence, calibration };
}

/**
 * The share (0 to 1) of frustrated observations that a later observation of the same block answers
 * with understood or flow. Entries keep their file order, which is chronological within a block.
 */
function frustrationRecovery(entries: readonly LogEntry[]): number {
  const byBlock = new Map<string, string[]>();
  for (const entry of entries) {
    if (entry.type !== 'observation' || typeof entry.category !== 'string') continue;
    byBlock.set(entry.blockId, [...(byBlock.get(entry.blockId) ?? []), entry.category]);
  }
  let frustrated = 0;
  let recovered = 0;
  for (const categories of byBlock.values()) {
    categories.forEach((category, index) => {
      if (category !== 'frustrated') return;
      frustrated += 1;
      if (categories.slice(index + 1).some((later) => later === 'understood' || later === 'flow')) recovered += 1;
    });
  }
  return frustrated === 0 ? 1 : recovered / frustrated;
}

/** The mistake kinds of the window with their counts. Observations without a kind are not counted. */
function mistakeKindsOf(scope: Scope): Record<string, number> {
  const kinds: Record<string, number> = {};
  for (const entry of scope.entries) {
    if (entry.type !== 'observation' || entry.category !== 'mistake') continue;
    if (typeof entry.kind !== 'string' || entry.kind === '') continue;
    kinds[entry.kind] = (kinds[entry.kind] ?? 0) + 1;
  }
  return kinds;
}

/**
 * The eight axes over the last `window` blocks. Each axis is `{ score, n }`: the score is 0 to 100
 * and `null` when `n` is below the axis minimum. `today` (`YYYY-MM-DD`) bounds the review dates.
 */
export function computeAxes(
  entries: readonly LogEntry[],
  reviews: readonly ReviewFile[],
  window: number = WINDOW_BLOCKS,
  today: string = NO_UPPER_DATE,
): Axes {
  return axesOf(windowScope(entries, window), reviews, today);
}

/** The full computation for a card: axes, axes per learning type, the window and the mistake kinds. */
export function buildCard(
  entries: readonly LogEntry[],
  reviews: readonly ReviewFile[],
  name: string | null,
  now: number,
): ProfileCard {
  const scope = windowScope(entries, WINDOW_BLOCKS);
  const today = dayOf(now);
  const types = [...new Set(scope.blocks.map((block) => block.learningType).filter((type): type is LearningType => type !== null))];
  const byType: Record<LearningType, TypeCard> = {};
  for (const type of types) {
    byType[type] = { axes: axesOf(typeScope(entries, scope, type), reviews, today) };
  }
  const trimmed = name?.trim() ?? '';
  return {
    schema: PROFILE_SCHEMA,
    schemaVersion: SCHEMA_VERSION,
    formulaVersion: FORMULA_VERSION,
    name: trimmed === '' ? null : trimmed,
    generated: new Date(now).toISOString(),
    window: { blocks: scope.blocks.length, hours: round1(scope.blocks.reduce((sum, block) => sum + block.minutes, 0) / 60) },
    axes: axesOf(scope, reviews, today),
    byType,
    mistakeKinds: mistakeKindsOf(scope),
  };
}

/** The eight scores in axis order, for the cockpit bars. */
export function barsOf(axes: Axes): ScoreBar[] {
  return AXIS_IDS.map((id) => ({ axis: id, score: axes[id].score }));
}

/** The result of reading a card someone else exported. `found` is the value that was refused, for the reply. */
export type CardCheck =
  | { ok: true; card: ProfileCard }
  | { ok: false; reason: 'notCard' | 'schemaVersion' | 'formula'; found: unknown };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Checks a parsed card for comparison: its schema, its schema version, its formula version and its eight axes.
 * Only the axes and the name are read; the other fields of the returned card are placeholders.
 */
export function parseCard(value: unknown): CardCheck {
  if (!isRecord(value) || value.schema !== PROFILE_SCHEMA || !isRecord(value.axes)) {
    return { ok: false, reason: 'notCard', found: undefined };
  }
  if (value.schemaVersion !== SCHEMA_VERSION) return { ok: false, reason: 'schemaVersion', found: value.schemaVersion };
  if (value.formulaVersion !== FORMULA_VERSION) return { ok: false, reason: 'formula', found: value.formulaVersion };
  const axes = {} as Axes;
  for (const id of AXIS_IDS) {
    const axis = value.axes[id];
    const score = isRecord(axis) ? axis.score : undefined;
    const valid = score === null || (typeof score === 'number' && Number.isFinite(score));
    if (!isRecord(axis) || !valid || typeof axis.n !== 'number') return { ok: false, reason: 'notCard', found: undefined };
    axes[id] = { score: score as number | null, n: axis.n };
  }
  return {
    ok: true,
    card: {
      schema: PROFILE_SCHEMA,
      schemaVersion: SCHEMA_VERSION,
      formulaVersion: FORMULA_VERSION,
      name: typeof value.name === 'string' && value.name.trim() !== '' ? value.name.trim() : null,
      generated: typeof value.generated === 'string' ? value.generated : '',
      window: { blocks: 0, hours: 0 },
      axes,
      byType: {},
      mistakeKinds: {},
    },
  };
}

/** One axis that both cards score, with the absolute difference of the two scores. */
export type Difference = { axis: AxisId; mine: number; theirs: number; difference: number };

/** The axes with a score on both sides, largest absolute difference first (ties in axis order). `null` on either side skips the axis. */
export function topDifferences(mine: Axes, theirs: Axes, count: number = 3): Difference[] {
  const compared: Difference[] = [];
  for (const axis of AXIS_IDS) {
    const a = mine[axis].score;
    const b = theirs[axis].score;
    if (a === null || b === null) continue;
    compared.push({ axis, mine: a, theirs: b, difference: Math.abs(a - b) });
  }
  const order = (axis: AxisId): number => AXIS_IDS.indexOf(axis);
  return compared.sort((x, y) => y.difference - x.difference || order(x.axis) - order(y.axis)).slice(0, count);
}
