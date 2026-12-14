import type { Lang, ScoreBar } from '../types';
import { strings } from './i18n';
import type { AxisId, Difference, ProfileCard } from './profile';
import { AXIS_IDS, FORMULA_VERSION, SCHEMA_VERSION } from './profile';

// Pure text for the profile commands and the cockpit: the bars, the `/learn profile` reply and the `/learn compare` reply.

const BAR_CELLS = 10;

/** Why a card cannot be compared, with the path as the learner typed it. `found` is what the other card holds. */
export type Refusal = {
  reason: 'unreadable' | 'notCard' | 'schemaVersion' | 'formula';
  path: string;
  found?: unknown;
};

/** The outcome of `/learn compare`: the two cards and their largest differences, or a refusal. */
export type CompareOutcome =
  | { ok: true; mine: ProfileCard; theirs: ProfileCard; differences: Difference[]; svgPath: string }
  | { ok: false; refusal: Refusal };

/** One line per bar: `Label ▇▇▇▇▇▇▇░░░ 72`, with `–` and empty cells for an axis without a score. */
export function barLines(bars: readonly ScoreBar[], lang: Lang): string[] {
  const t = strings(lang);
  const labels = bars.map((bar) => t.radarAxis[bar.axis as AxisId] ?? bar.axis);
  const width = Math.max(0, ...labels.map((label) => label.length));
  return bars.map((bar, index) => {
    const score = bar.score;
    const filled = score === null ? 0 : Math.round(Math.min(100, Math.max(0, score)) / 10);
    const cells = '▇'.repeat(filled) + '░'.repeat(BAR_CELLS - filled);
    return `${(labels[index] ?? bar.axis).padEnd(width)} ${cells} ${score === null ? '–' : String(score)}`;
  });
}

/** The reply to `/learn profile`: the chart's path, then the eight axes with score and sample size. */
export function profileReply(card: ProfileCard, svgPath: string, lang: Lang): string {
  const t = strings(lang);
  const rows = AXIS_IDS.map((id) => {
    const { score, n } = card.axes[id];
    return `| ${t.radarAxis[id]} | ${score === null ? '–' : String(score)} | ${n} |`;
  });
  return [t.profileWritten(svgPath), '', t.profileTableHead, '|---|---|---|', ...rows].join('\n');
}

/** The reply to `/learn compare`: the refusal, or the three largest differences, one line each. */
export function compareReply(outcome: CompareOutcome, lang: Lang): string {
  const t = strings(lang);
  if (!outcome.ok) {
    const { reason, path, found } = outcome.refusal;
    switch (reason) {
      case 'unreadable':
        return t.compareRefusal.unreadable(path);
      case 'notCard':
        return t.compareRefusal.notCard(path);
      case 'schemaVersion':
        return t.compareRefusal.schemaVersion(found, SCHEMA_VERSION);
      case 'formula':
        return t.compareRefusal.formula(found, FORMULA_VERSION);
    }
  }
  const { mine, theirs, differences, svgPath } = outcome;
  const mineName = mine.name ?? t.radarLearnerA;
  const theirsName = theirs.name ?? t.radarLearnerB;
  const head = t.compareDone(mineName, theirsName, svgPath);
  const lines = differences.map((d) => t.compareDifference(t.radarAxis[d.axis], d.mine, d.theirs, d.difference));
  return [head, ...(lines.length > 0 ? lines : [t.compareNone])].join('\n');
}
