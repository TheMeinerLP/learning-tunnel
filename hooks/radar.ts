import type { Lang } from '../types';
import { strings } from './i18n';
import { AXIS_IDS, type ProfileCard } from './profile';

// The radar chart of a profile card: a pure function from the cards to an SVG string.
// Geometry is in viewBox units; the styles are inline, the colours neutral, and the dark variant comes from
// prefers-color-scheme, so the file reads on light and dark backgrounds without fonts or external assets.
// One card is drawn neutral. Two cards (an overlay from /learn compare) get a colour-blind-safe pair
// (blue and vermilion, Okabe-Ito), a legend, and both values in every axis label.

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
const LEGEND_Y = HEIGHT - 12;
/** The overlay colours, per background: blue and vermilion on light, lighter blue and orange on dark. */
const TONES = { light: ['#0072b2', '#d55e00'], dark: ['#56b4e9', '#e69f00'] } as const;

/** The colour of each overlay card: its stroke, its fill and its dots. Written after the neutral rules, so it wins. */
const toneRules = (colours: readonly string[]): string =>
  colours
    .map(
      (colour, index) =>
        `.tone${index}{stroke:${colour}}polygon.tone${index}{fill:${colour}}circle.tone${index}{fill:${colour}}rect.tone${index}{fill:${colour}}`,
    )
    .join('');

const STYLE = [
  '.ttl{fill:#1f2937;font-size:15px;font-weight:600}',
  '.lbl{fill:#1f2937;font-size:13px;font-weight:600}',
  '.sub{fill:#4b5563;font-size:11px}',
  '.grid{fill:none;stroke:#9ca3af;stroke-width:1}',
  '.spoke{stroke:#9ca3af;stroke-width:1}',
  '.card0{fill:#6b7280;fill-opacity:.18;stroke:#374151;stroke-width:2}',
  '.run0{fill:none;stroke:#374151;stroke-width:2}',
  '.dot0{fill:#374151}',
  '.card1{fill-opacity:.18;stroke-width:2}',
  '.run1{fill:none;stroke-width:2}',
  toneRules(TONES.light),
  '@media (prefers-color-scheme: dark){',
  '.ttl,.lbl{fill:#e5e7eb}.sub{fill:#9ca3af}.grid,.spoke{stroke:#6b7280}',
  '.card0{fill:#9ca3af;fill-opacity:.2;stroke:#e5e7eb}.run0{stroke:#e5e7eb}.dot0{fill:#e5e7eb}',
  toneRules(TONES.dark),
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

/** The classes of one card's shape: the neutral one, plus its tone in an overlay. */
const classOf = (base: string, index: number, overlay: boolean): string =>
  overlay ? `${base}${index} tone${index}` : `${base}${index}`;

/**
 * The shape of one card: a closed polygon when all eight axes have a score. A `null` axis breaks it:
 * the shape is drawn only as runs of neighbouring scores, and a single score on its own is a dot.
 */
function shapeOf(card: ProfileCard, index: number, overlay: boolean): string {
  const points = AXIS_IDS.map((id, axis) => {
    const score = card.axes[id].score;
    return score === null ? null : pointAt(axis, (R * score) / 100);
  });
  if (points.every((point) => point !== null)) {
    const polygon = points.map((point) => pointText(point as [number, number])).join(' ');
    return `<polygon class="${classOf('card', index, overlay)}" points="${polygon}"/>`;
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
        ? `<circle class="${classOf('dot', index, overlay)}" cx="${f(piece[0]?.[0] ?? 0)}" cy="${f(piece[0]?.[1] ?? 0)}" r="3"/>`
        : `<polyline class="${classOf('run', index, overlay)}" points="${piece.map(pointText).join(' ')}"/>`,
    )
    .join('');
}

/** The label of one axis: its name, then the score of each card (an en dash for `null`) and the sample sizes. */
function labelOf(cards: readonly ProfileCard[], index: number, lang: Lang): string {
  const id = AXIS_IDS[index];
  if (id === undefined) return '';
  const [x, y] = pointAt(index, LABEL_R);
  const scores = cards.map((card) => (card.axes[id].score === null ? '–' : String(card.axes[id].score))).join(' | ');
  const sizes = cards.map((card) => (HOURS_AXES.has(id) ? `${card.axes[id].n} h` : String(card.axes[id].n))).join(' | ');
  const anchor = anchorOf(index);
  const name = strings(lang).radarAxis[id];
  return [
    `<text class="lbl" x="${f(x)}" y="${f(y)}" text-anchor="${anchor}">${escapeXml(name)}</text>`,
    `<text class="sub" x="${f(x)}" y="${f(y + 14)}" text-anchor="${anchor}">${escapeXml(`${scores} · n ${sizes}`)}</text>`,
  ].join('');
}

/** The name of a card in the chart: its own name, or `Learner` alone, or the place's fallback in an overlay. */
function nameOf(card: ProfileCard, index: number, cards: readonly ProfileCard[], lang: Lang): string {
  const t = strings(lang);
  if (card.name !== null) return card.name;
  if (cards.length === 1) return t.radarLearner;
  return index === 0 ? t.radarLearnerA : t.radarLearnerB;
}

/** The title: the name or `Learner`, the day of the card and the number of blocks in its window. An overlay gets the two names. */
function titleOf(cards: readonly ProfileCard[], lang: Lang): string {
  const t = strings(lang);
  const first = cards[0];
  const second = cards[1];
  if (first === undefined) return t.radarLearner;
  if (second !== undefined) return t.radarCompare(nameOf(first, 0, cards, lang), nameOf(second, 1, cards, lang));
  return t.radarTitle(nameOf(first, 0, cards, lang), first.generated.slice(0, 10), first.window.blocks);
}

/** The legend of an overlay: a swatch and the name of each card, in the card's tone. */
function legendOf(cards: readonly ProfileCard[], lang: Lang): string {
  return cards
    .map((card, index) => {
      const x = CX - 150 + index * 170;
      return [
        `<rect class="tone${index}" x="${f(x)}" y="${f(LEGEND_Y - 10)}" width="12" height="12" rx="2"/>`,
        `<text class="lbl" x="${f(x + 18)}" y="${f(LEGEND_Y)}">${escapeXml(nameOf(card, index, cards, lang))}</text>`,
      ].join('');
    })
    .join('');
}

/**
 * The SVG for the cards: eight axes in fixed order, the rings, one shape per card and the labels.
 * One card is drawn neutral. Two cards form an overlay with tones, a legend and both values per axis.
 * More than two cards are not supported: there are two tones.
 */
export function radarSvg(cards: readonly ProfileCard[], lang: Lang): string {
  const overlay = cards.length > 1;
  const rings = RINGS.map((level) => {
    const points = AXIS_IDS.map((_, index) => pointText(pointAt(index, (R * level) / 100))).join(' ');
    return `<polygon class="grid" points="${points}"/>`;
  });
  const spokes = AXIS_IDS.map((_, index) => {
    const [x, y] = pointAt(index, R);
    return `<line class="spoke" x1="${f(CX)}" y1="${f(CY)}" x2="${f(x)}" y2="${f(y)}"/>`;
  });
  const shapes = cards.map((card, index) => shapeOf(card, index, overlay));
  const labels = cards.length === 0 ? [] : AXIS_IDS.map((_, index) => labelOf(cards, index, lang));
  const title = escapeXml(titleOf(cards, lang));
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${title}">`,
    `<style>${STYLE}</style>`,
    `<text class="ttl" x="${f(CX)}" y="30" text-anchor="middle">${title}</text>`,
    ...rings,
    ...spokes,
    ...shapes,
    ...labels,
    ...(overlay ? [legendOf(cards, lang)] : []),
    '</svg>',
    '',
  ].join('\n');
}
