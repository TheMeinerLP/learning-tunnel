import type { Lang } from '../types';
import { strings } from './i18n';
import { AXIS_IDS, type ProfileCard } from './profile';

// The radar chart of a profile card: a pure function from the cards to an SVG string.
// Geometry is in viewBox units; the styles are inline, the colours neutral, and the dark variant comes from
// prefers-color-scheme, so the file reads on light and dark backgrounds without fonts or external assets.

const WIDTH = 560;
const HEIGHT = 460;
const CX = WIDTH / 2;
const CY = 260;
/** Radius of the 100 ring. */
const R = 120;
/** Distance from the centre to the labels. */
const LABEL_R = R + 30;
const RINGS = [25, 50, 75, 100];
/** Axes that count in blocks of hours; their small print shows the hours. */
const HOURS_AXES = new Set(['focus', 'curiosity']);

const STYLE = [
  '.ttl{fill:#1f2937;font-size:15px;font-weight:600}',
  '.lbl{fill:#1f2937;font-size:13px;font-weight:600}',
  '.sub{fill:#4b5563;font-size:11px}',
  '.grid{fill:none;stroke:#9ca3af;stroke-width:1}',
  '.spoke{stroke:#9ca3af;stroke-width:1}',
  '.card0{fill:#6b7280;fill-opacity:.18;stroke:#374151;stroke-width:2}',
  '.run0{fill:none;stroke:#374151;stroke-width:2}',
  '.dot0{fill:#374151}',
  '@media (prefers-color-scheme: dark){',
  '.ttl,.lbl{fill:#e5e7eb}.sub{fill:#9ca3af}.grid,.spoke{stroke:#6b7280}',
  '.card0{fill:#9ca3af;fill-opacity:.2;stroke:#e5e7eb}.run0{stroke:#e5e7eb}.dot0{fill:#e5e7eb}',
  '}',
].join('');

const escapeXml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const f = (value: number): string => value.toFixed(1);

/** The angle of axis `index`: the first axis points up, the others follow clockwise. */
function angleOf(index: number): number {
  return -Math.PI / 2 + (index * 2 * Math.PI) / AXIS_IDS.length;
}

const pointAt = (index: number, radius: number): [number, number] => {
  const angle = angleOf(index);
  return [CX + radius * Math.cos(angle), CY + radius * Math.sin(angle)];
};

const pointText = ([x, y]: [number, number]): string => `${f(x)},${f(y)}`;

/** Where the label of an axis is anchored: beside the axis for the sides, centred at the top and bottom. */
function anchorOf(index: number): 'start' | 'middle' | 'end' {
  const cos = Math.cos(angleOf(index));
  if (cos > 0.2) return 'start';
  if (cos < -0.2) return 'end';
  return 'middle';
}

/**
 * The shape of one card: a closed polygon when all eight axes have a score. A `null` axis breaks it:
 * the shape is drawn only as runs of neighbouring scores, and a single score on its own is a dot.
 */
function shapeOf(card: ProfileCard, index: number): string {
  const points = AXIS_IDS.map((id, axis) => {
    const score = card.axes[id].score;
    return score === null ? null : pointAt(axis, (R * score) / 100);
  });
  if (points.every((point) => point !== null)) {
    return `<polygon class="card${index}" points="${points.map((point) => pointText(point as [number, number])).join(' ')}"/>`;
  }
  const start = points.findIndex((point) => point === null);
  const runs: [number, number][][] = [];
  let run: [number, number][] = [];
  for (let step = 1; step <= AXIS_IDS.length; step++) {
    const point = points[(start + step) % AXIS_IDS.length] ?? null;
    if (point === null) {
      if (run.length > 0) runs.push(run);
      run = [];
    } else {
      run.push(point);
    }
  }
  return runs
    .map((piece) =>
      piece.length === 1
        ? `<circle class="dot${index}" cx="${f(piece[0]?.[0] ?? 0)}" cy="${f(piece[0]?.[1] ?? 0)}" r="3"/>`
        : `<polyline class="run${index}" points="${piece.map(pointText).join(' ')}"/>`,
    )
    .join('');
}

/** The label of one axis: its name, then its score (or an en dash for `null`) and sample size. */
function labelOf(card: ProfileCard, index: number, lang: Lang): string {
  const id = AXIS_IDS[index];
  if (id === undefined) return '';
  const axis = card.axes[id];
  const [x, y] = pointAt(index, LABEL_R);
  const score = axis.score === null ? '–' : String(axis.score);
  const size = HOURS_AXES.has(id) ? `${axis.n} h` : String(axis.n);
  const anchor = anchorOf(index);
  const name = strings(lang).radarAxis[id];
  return [
    `<text class="lbl" x="${f(x)}" y="${f(y)}" text-anchor="${anchor}">${escapeXml(name)}</text>`,
    `<text class="sub" x="${f(x)}" y="${f(y + 14)}" text-anchor="${anchor}">${escapeXml(`${score} · n ${size}`)}</text>`,
  ].join('');
}

/** The title: the name or `Learner`, the day of the card and the number of blocks in its window. */
function titleOf(cards: readonly ProfileCard[], lang: Lang): string {
  const t = strings(lang);
  const first = cards[0];
  if (first === undefined) return t.radarLearner;
  const who = first.name ?? t.radarLearner;
  return t.radarTitle(who, first.generated.slice(0, 10), first.window.blocks);
}

/**
 * The SVG for the cards: eight axes in fixed order, the rings, one shape per card and the labels.
 * Every card in the list is drawn as its own shape; with one card there is no legend.
 */
export function radarSvg(cards: readonly ProfileCard[], lang: Lang): string {
  const rings = RINGS.map((level) => {
    const points = AXIS_IDS.map((_, index) => pointText(pointAt(index, (R * level) / 100))).join(' ');
    return `<polygon class="grid" points="${points}"/>`;
  });
  const spokes = AXIS_IDS.map((_, index) => {
    const [x, y] = pointAt(index, R);
    return `<line class="spoke" x1="${f(CX)}" y1="${f(CY)}" x2="${f(x)}" y2="${f(y)}"/>`;
  });
  const shapes = cards.map((card, index) => shapeOf(card, index));
  const labels = cards[0] === undefined ? [] : AXIS_IDS.map((_, index) => labelOf(cards[0] as ProfileCard, index, lang));
  const title = escapeXml(titleOf(cards, lang));
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${title}">`,
    `<style>${STYLE}</style>`,
    `<text class="ttl" x="${f(CX)}" y="30" text-anchor="middle">${title}</text>`,
    ...rings,
    ...spokes,
    ...shapes,
    ...labels,
    '</svg>',
    '',
  ].join('\n');
}
