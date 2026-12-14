import type { Block, ChainItem, Lang, TunnelView } from '../types';
import { strings } from './i18n';

export const PANE = 'tunnel';
export const CONTEXT_SECTION = 'learning-tunnel:tunnel';
export const DEFAULT_MINUTES = 45;
export const MIN_MINUTES = 5;
export const MAX_MINUTES = 240;
export const EVIDENCE_MAX = 200;
export const SECRET_NOTE = '[filtered]';

export const CATEGORIES = [
  'understood',
  'misconception',
  'compiler-error',
  'analogy-landed',
  'analogy-missed',
  'visual-helped',
  'why-question',
  'drifted',
  'frustrated',
  'flow',
] as const;
export type Category = (typeof CATEGORIES)[number];

export type Command =
  | { kind: 'status' }
  | { kind: 'stop' }
  | { kind: 'usage' }
  | { kind: 'start'; topic: string; minutes: number };

/** Reads the arguments of `/learn`: empty, `stop`, or `<topic> [minutes]`. */
export function parseCommand(args: string, defaultMinutes: number = DEFAULT_MINUTES): Command {
  const words = args.trim().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return { kind: 'status' };
  if (words.length === 1 && words[0]?.toLowerCase() === 'stop') return { kind: 'stop' };
  let minutes = defaultMinutes;
  const last = words[words.length - 1] ?? '';
  if (words.length > 1 && /^\d+$/.test(last)) {
    minutes = clampMinutes(Number(last));
    words.pop();
  }
  const topic = words.join(' ');
  if (topic === '') return { kind: 'usage' };
  return { kind: 'start', topic, minutes };
}

export function clampMinutes(minutes: number): number {
  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(minutes)));
}

/** File-name-safe key for a topic, e.g. `rust` or `ownership-rules`. */
export function slugify(topic: string): string {
  const slug = topic
    .trim()
    .toLowerCase()
    .replace(/[\s/\\:*?"<>|]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug === '' ? 'untitled' : slug;
}

const PARK_PREFIX = /^park:\s*/i;

/**
 * Returns the texts of the `park:` lines if every non-empty line starts that way.
 * Otherwise `null`: the prompt is then an ordinary prompt.
 */
export function parkTexts(text: string): string[] | null {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
  if (lines.length === 0 || !lines.every((line) => PARK_PREFIX.test(line))) return null;
  return lines.map((line) => line.replace(PARK_PREFIX, '').trim()).filter((line) => line !== '');
}

const SECRET_PATTERNS: readonly RegExp[] = [
  /-----BEGIN /,
  /\bghp_[A-Za-z0-9]{10,}/,
  /\bsk-[A-Za-z0-9_-]{10,}/,
  /\bAKIA[0-9A-Z]{16}/,
  /password\s*[=:]/i,
  /passwort/i,
];

/** Detects simple secret patterns: key header, known token prefixes, password lines, long tokens. */
export function isSecretLike(text: string): boolean {
  if (SECRET_PATTERNS.some((pattern) => pattern.test(text))) return true;
  const runs = text.match(/[A-Za-z0-9+/=_-]{40,}/g) ?? [];
  return runs.some(isTokenLike);
}

/** A long run of characters that mixes letters and digits and is not a path. */
function isTokenLike(run: string): boolean {
  return /[A-Za-z]/.test(run) && /[0-9]/.test(run) && run.split('/').length <= 2;
}

/** Text for the log and the parking lot: a suspected secret is replaced by `[filtered]`. */
export function filterText(text: string): string {
  return isSecretLike(text) ? SECRET_NOTE : text;
}

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max);
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

export function dayOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function clockOf(ms: number): string {
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function stampOf(ms: number): string {
  return `${dayOf(ms)} ${clockOf(ms)}`;
}

/** The block start as `YYYY-MM-DD-HHMM` (local time), the prefix of its report file name. */
export function reportStampOf(ms: number): string {
  return `${dayOf(ms)}-${clockOf(ms).replace(':', '')}`;
}

export function minutesLeft(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 60_000));
}

export function jsonLine(entry: Record<string, unknown>): string {
  return `${JSON.stringify(entry)}\n`;
}

export function parkLine(ms: number, topic: string, text: string): string {
  return `- ${stampOf(ms)} (${topic}) ${text}`;
}

/** The section between the summary markers, without the markers. */
export function summaryOf(markdown: string): string | null {
  const match = /<!--\s*summary:start\s*-->([\s\S]*?)<!--\s*summary:end\s*-->/.exec(markdown);
  return match?.[1]?.trim() ?? null;
}

/** Context read at block start and kept for the block: the rules, then the summaries. */
export function buildContext(
  topic: string,
  profile: string | null,
  topicState: string | null,
  rules: string | null,
): string {
  const profileSummary = profile === null ? null : summaryOf(profile);
  const stateSummary = topicState === null ? null : summaryOf(topicState);
  return [
    'Teaching rules (rules.md):',
    rules?.trim() || '(no rules file)',
    '',
    'Learner profile (summary):',
    profileSummary || '(no summary yet)',
    '',
    `State of the topic ${topic}:`,
    stateSummary || '(no concept state yet)',
  ].join('\n');
}

export function chainText(block: Block): string {
  return block.chain.length === 0
    ? strings(block.lang).chainEmpty
    : block.chain.map((step) => step.concept).join(' → ');
}

export function statusLine(block: Block, now: number): string {
  const left = block.isEnded ? null : minutesLeft(block.endsAt, now);
  return strings(block.lang).statusLine(block.topic, left);
}

export function statusText(block: Block, now: number): string {
  const left = block.isEnded ? null : minutesLeft(block.endsAt, now);
  return strings(block.lang).statusText(
    block.topic,
    left,
    block.stage || strings(block.lang).stageStart,
    block.goal,
  );
}

/** The reply to `/learn <topic>`. The first block ever also asks for what the learner already knows. */
export function startReply(block: Block, minutes: number, firstBlock: boolean): string {
  const t = strings(block.lang);
  const ritual = t.startRitual(block.topic, minutes, clockOf(block.endsAt));
  return firstBlock ? `${ritual}\n${t.firstBlockLine}` : ritual;
}

/** True when the profile has no summary yet (missing, without markers, or empty between them). */
export function isFirstBlock(profile: string | null): boolean {
  return !(profile !== null && summaryOf(profile));
}

export function viewOf(block: Block): TunnelView {
  return {
    lang: block.lang,
    topic: block.topic,
    goal: block.goal,
    endsAt: block.endsAt,
    stage: block.stage,
    chain: block.chain,
    parked: block.parked,
    parkedLast: block.parkedLast,
    isEnded: block.isEnded,
    summary: block.summary,
  };
}

/** The lines of the pane, from the view and the current time. `lang` is used when no block runs. */
export function paneLines(view: TunnelView | null, now: number, lang: Lang): string[] {
  const t = strings(view?.lang ?? lang);
  if (view === null) return [t.paneNoBlock, t.paneStartHint];
  const lines = [
    t.paneTopic(view.topic),
    t.paneGoal(view.goal),
    view.isEnded ? t.paneEnded : t.paneTimeLeft(minutesLeft(view.endsAt, now)),
    t.paneStage(view.stage || t.stageStart),
    t.paneChain(chainLine(view.chain, t.chainEmpty)),
    t.paneParked(view.parked),
    ...view.parkedLast.map((text) => `  · ${text}`),
  ];
  if (view.summary !== null) lines.push('', t.paneAnalysis, view.summary);
  return lines;
}

function chainLine(chain: readonly ChainItem[], empty: string): string {
  return chain.length === 0 ? empty : chain.map((step) => step.concept).join(' → ');
}

/** The section the tutor gets with every request in the system prompt. */
export function composeText(block: Block): string {
  return [
    `learning-tunnel: block "${block.topic}" runs until ${clockOf(block.endsAt)}. Stage: ${block.stage || 'start'}.`,
    '',
    block.context,
    '',
    'Observation (mandatory):',
    '- After every answer, call learn_observe: category, concept, evidence (a short quote from the learner\'s last message, at most 200 characters).',
    '- Call learn_progress when the stage or a concept changes; for a new concept, name what it builds on.',
    '- Your observation is your own judgement; it will later be checked against the learner\'s original words.',
  ].join('\n');
}

/** The context for the tutor at the first prompt after the block ended: recall questions and a closing line. */
export function exitRitual(block: Block): string {
  return strings(block.lang).exitRitual(block.topic, chainText(block));
}

export type ReportPaths = {
  log: string;
  profile: string;
  topic: string;
  report: string;
  /** The last reports of the topic, newest first, at most three. */
  earlier: readonly string[];
};

/** The brief for the analysis agent (Haiku). Output: at most five lines. */
export function analysisPrompt(block: Block, files: ReportPaths, day: string): string {
  return strings(block.lang).analysisBrief({
    blockId: block.blockId,
    topic: block.topic,
    from: stampOf(block.startedAt),
    to: stampOf(block.endsAt),
    day,
    files,
  });
}
