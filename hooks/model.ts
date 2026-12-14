import type { Block, ChainItem, LearningType, Lang, TunnelView } from '../types';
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
  'mistake',
  'recall-succeeded',
  'recall-failed',
  'analogy-landed',
  'analogy-missed',
  'visual-helped',
  'why-question',
  'transfer-succeeded',
  'transfer-failed',
  'drifted',
  'frustrated',
  'flow',
] as const;
export type Category = (typeof CATEGORIES)[number];

/** The old category, still accepted: stored as `mistake` with `kind: "compiler"`. */
export const COMPILER_ALIAS = 'compiler-error';
/** The longest `kind` of an observation; longer values are cut. */
export const KIND_MAX = 40;

/** The presets: each has its own rules template. Any other learning type is a custom slug. */
export const PRESET_TYPES = ['code', 'concept', 'language', 'method', 'math'] as const;
export type PresetType = (typeof PRESET_TYPES)[number];

/** A learning type is a slug: lower case letters, digits and hyphens, at most 30 characters. */
const TYPE_SLUG = /^[a-z0-9-]{1,30}$/;

export function isLearningType(value: string): value is LearningType {
  return TYPE_SLUG.test(value);
}

export function isPresetType(value: string): value is PresetType {
  return (PRESET_TYPES as readonly string[]).includes(value);
}

export type Command =
  | { kind: 'status' }
  | { kind: 'stop' }
  | { kind: 'usage' }
  | { kind: 'profile' }
  | { kind: 'compare'; path: string }
  | { kind: 'start'; topic: string; minutes: number; type: LearningType | null };

/** `type:<slug>` as one word: the slug, or `null` if the word is not a type prefix or the slug is invalid. */
function typeOfPrefix(word: string): LearningType | null {
  const match = /^type:(.*)$/i.exec(word);
  if (match === null) return null;
  const slug = (match[1] ?? '').toLowerCase();
  return isLearningType(slug) ? slug : null;
}

/**
 * Reads the arguments of `/learn`: empty, `stop`, `profile`, `compare <path>`, or `<topic> [minutes] [type]`.
 * `profile` and `compare` as the first word are reserved: a topic cannot be named that way.
 * The minutes are a number and may stand anywhere. The type is a `type:<slug>` word, or a
 * preset word as the last word after the topic. Every other word is part of the topic.
 */
export function parseCommand(args: string, defaultMinutes: number = DEFAULT_MINUTES): Command {
  const words = args.trim().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return { kind: 'status' };
  if (words.length === 1 && words[0]?.toLowerCase() === 'stop') return { kind: 'stop' };
  const first = words[0]?.toLowerCase();
  if (first === 'profile') return words.length === 1 ? { kind: 'profile' } : { kind: 'usage' };
  if (first === 'compare') {
    const path = words.slice(1).join(' ');
    return path === '' ? { kind: 'usage' } : { kind: 'compare', path };
  }
  const rest = [...words];
  let minutes = defaultMinutes;
  const digitAt = rest.findLastIndex((word) => /^\d+$/.test(word));
  if (words.length > 1 && digitAt !== -1) {
    minutes = clampMinutes(Number(rest[digitAt]));
    rest.splice(digitAt, 1);
  }
  let type: LearningType | null = null;
  const prefixAt = rest.findLastIndex((word) => typeOfPrefix(word) !== null);
  if (prefixAt !== -1) {
    type = typeOfPrefix(rest[prefixAt] ?? '');
    rest.splice(prefixAt, 1);
  } else if (rest.length > 1 && isPresetType((rest[rest.length - 1] ?? '').toLowerCase())) {
    type = (rest.pop() ?? '').toLowerCase();
  }
  const topic = rest.join(' ');
  if (topic === '') return { kind: 'usage' };
  return { kind: 'start', topic, minutes, type };
}

export type PromptFeatures = {
  questionMarks: number;
  hasCode: boolean;
  isCorrection: boolean;
  lang: Lang | null;
  words: number;
};

const CORRECTION =
  /^(no|nein)[,!. ]|\bI meant\b|\bich meinte\b|\bsorry\b|\bcorrection\b|\bkorrigier/i;
const EN_WORDS: ReadonlySet<string> = new Set(['the', 'and', 'is', 'what', 'how', 'does', 'it', 'of', 'to', 'in', 'a', 'that', 'this', 'with', 'for', 'are', 'not']);
const DE_WORDS: ReadonlySet<string> = new Set(['der', 'die', 'das', 'und', 'ist', 'ich', 'nicht', 'zu', 'mit', 'ein', 'eine', 'wie', 'was', 'den', 'dem', 'auf', 'sich', 'von', 'auch']);

/**
 * Pure: cheap features of a prompt, computed from the raw text without a model call.
 * The language is guessed from stop words (at least two hits, clearly more than the other language), otherwise `null`.
 */
export function promptFeatures(text: string): PromptFeatures {
  const tokens = text.toLowerCase().split(/[^\p{L}]+/u).filter((token) => token !== '');
  const en = tokens.filter((token) => EN_WORDS.has(token)).length;
  const de = tokens.filter((token) => DE_WORDS.has(token)).length;
  let lang: Lang | null = null;
  if (de >= 2 && de > en) lang = 'de';
  else if (en >= 2 && en > de) lang = 'en';
  return {
    questionMarks: (text.match(/\?/g) ?? []).length,
    hasCode: text.includes('```') || /^ {4}\S/m.test(text),
    isCorrection: CORRECTION.test(text.trim()),
    lang,
    words: text.trim().split(/\s+/).filter((word) => word !== '').length,
  };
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

/**
 * The learning type from the frontmatter of a topic file (`learning_type: <slug>`), or `null`
 * if there is no valid one.
 */
export function readTopicType(markdown: string | null): LearningType | null {
  if (markdown === null) return null;
  const match = FRONTMATTER.exec(markdown);
  const line = (match?.[1] ?? '').split(/\r?\n/).find((field) => /^learning_type:/.test(field));
  const value = line?.slice('learning_type:'.length).trim() ?? '';
  return isLearningType(value) ? value : null;
}

const FRONTMATTER = /^---\r?\n((?:[\s\S]*?\r?\n)?)---(?:\r?\n|$)/;

/**
 * The topic file with `learning_type: <type>` set in its frontmatter. Other fields and the body are kept.
 * A file without frontmatter gets one; a missing file becomes a new one with the summary markers.
 */
export function withLearningType(markdown: string | null, type: LearningType): string {
  const line = `learning_type: ${type}`;
  if (markdown === null || markdown.trim() === '') {
    return `---\n${line}\n---\n\n<!-- summary:start -->\n<!-- summary:end -->\n`;
  }
  const match = FRONTMATTER.exec(markdown);
  if (match === null) return `---\n${line}\n---\n\n${markdown}`;
  const fields = (match[1] ?? '').split(/\r?\n/).filter((field) => field !== '' && !/^learning_type:/.test(field));
  const body = markdown.slice(match[0].length);
  return `---\n${[...fields, line].join('\n')}\n---\n${body}`;
}

/** Context read at block start and kept for the block: the rules, then the summaries. */
export function buildContext(
  topic: string,
  profile: string | null,
  topicState: string | null,
  rules: string | null,
  topicRules: string | null,
  type: LearningType | null,
): string {
  const profileSummary = profile === null ? null : summaryOf(profile);
  const stateSummary = topicState === null ? null : summaryOf(topicState);
  return [
    'Teaching rules (rules.md):',
    rules?.trim() || '(no rules file)',
    '',
    'Topic rules (topics/<slug>.rules.md):',
    topicRules?.trim() || '(no topic rules yet)',
    '',
    typeLine(type),
    '',
    'Learner profile (summary):',
    profileSummary || '(no summary yet)',
    '',
    `State of the topic ${topic}:`,
    stateSummary || '(no concept state yet)',
  ].join('\n');
}

/** The learning type line of the tutor context: the type, a custom type, or the question to ask. */
function typeLine(type: LearningType | null): string {
  if (type === null) {
    return 'Learning type: not set yet. Ask the learner once, in one line, which type the topic is (code, concept, language, method, math, or a word of their own), then call learn_progress with type.';
  }
  if (isPresetType(type)) return `Learning type: ${type}.`;
  return `Learning type: ${type} (custom). Its topic rules file was seeded with a generic template: derive 3 to 6 rules that fit this type, ask the learner to confirm them in one line, then write them into the list of that file.`;
}

/** The rules template for a learning type: the preset's, or the generic one for a custom type. */
export function templateOf(type: LearningType, lang: Lang): string {
  const t = strings(lang);
  return isPresetType(type) ? t.typeRules[type] : t.customTypeRules;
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
  const withProfile = firstBlock ? `${ritual}\n${t.firstBlockLine}` : ritual;
  return block.learningType === null ? `${withProfile}\n${t.typeQuestion}` : withProfile;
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
    reviewsDue: block.reviewsDue,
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
    t.paneReviewsDue(view.reviewsDue),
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
    `- ${strings(block.lang).observeTransfer}`,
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
  /** The review queue of the topic, read only for the analysis. */
  reviews: string;
};

/** The brief for the analysis agent (Haiku). Output: at most five lines. */
export function analysisPrompt(block: Block, files: ReportPaths, day: string): string {
  return strings(block.lang).analysisBrief({
    blockId: block.blockId,
    topic: block.topic,
    from: stampOf(block.startedAt),
    to: stampOf(block.endsAt),
    day,
    learningType: block.learningType,
    files,
  });
}
