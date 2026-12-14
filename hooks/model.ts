import type { Block, ChainItem, TunnelView } from '../types';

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

export const USAGE = 'Usage: /learn <topic> [minutes] · /learn stop';

export type Command =
  | { kind: 'status' }
  | { kind: 'stop' }
  | { kind: 'usage' }
  | { kind: 'start'; topic: string; minutes: number };

/** Reads the arguments of `/learn`: empty, `stop`, or `<topic> [minutes]`. */
export function parseCommand(args: string): Command {
  const words = args.trim().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return { kind: 'status' };
  if (words.length === 1 && words[0]?.toLowerCase() === 'stop') return { kind: 'stop' };
  let minutes = DEFAULT_MINUTES;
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

/** Context read at block start and kept for the block. */
export function buildContext(
  topic: string,
  profile: string | null,
  topicState: string | null,
): string {
  const profileSummary = profile === null ? null : summaryOf(profile);
  const stateSummary = topicState === null ? null : summaryOf(topicState);
  return [
    'Learner profile (summary):',
    profileSummary ?? '(no summary yet)',
    '',
    `State of the topic ${topic}:`,
    stateSummary ?? '(no concept state yet)',
  ].join('\n');
}

export function chainText(block: Block): string {
  return block.chain.length === 0
    ? '(empty so far)'
    : block.chain.map((step) => step.concept).join(' → ');
}

export function statusLine(block: Block, now: number): string {
  return block.isEnded
    ? `${block.topic} · block ended`
    : `${block.topic} · ${minutesLeft(block.endsAt, now)} min left`;
}

export function statusText(block: Block, now: number): string {
  return block.isEnded
    ? `Learning block "${block.topic}" has ended. The analysis is running or done.`
    : `Learning block "${block.topic}": ${minutesLeft(block.endsAt, now)} min left, stage: ${block.stage || 'start'}, goal: ${block.goal ?? 'still open'}.`;
}

export function startReply(block: Block, minutes: number): string {
  return [
    `Learning block "${block.topic}" runs ${minutes} min, until ${clockOf(block.endsAt)}.`,
    'Music on. Clear your head: send everything on your mind as `park: …` lines. Then the goal of this block in one sentence.',
  ].join('\n');
}

export function viewOf(block: Block): TunnelView {
  return {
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

/** The lines of the pane, from the view and the current time. */
export function paneLines(view: TunnelView | null, now: number): string[] {
  if (view === null) return ['No learning block in this session.', 'Start: /learn <topic> [minutes]'];
  const lines = [
    `Topic: ${view.topic}`,
    `Goal: ${view.goal ?? '(still open)'}`,
    view.isEnded ? 'Block ended' : `Time left: ${minutesLeft(view.endsAt, now)} min`,
    `Stage: ${view.stage || 'start'}`,
    `Concept chain: ${chainLine(view.chain)}`,
    `Parked: ${view.parked}`,
    ...view.parkedLast.map((text) => `  · ${text}`),
  ];
  if (view.summary !== null) lines.push('', 'Analysis:', view.summary);
  return lines;
}

function chainLine(chain: readonly ChainItem[]): string {
  return chain.length === 0 ? '(empty so far)' : chain.map((step) => step.concept).join(' → ');
}

/** The section the tutor gets with every request in the system prompt. */
export function composeText(block: Block): string {
  return [
    `learning-tunnel: block "${block.topic}" runs until ${clockOf(block.endsAt)}. Stage: ${block.stage || 'start'}.`,
    '',
    block.context,
    '',
    'Tunnel rules:',
    '- One task per message, short.',
    '- Do not mention unrelated projects.',
    "- Every new explanation: one analogy from the learner's world and the link to the previous concept.",
    '- The learner types the code, you review. Do not do it for them.',
    '',
    'Observation (mandatory):',
    '- After every answer, call learn_observe: category, concept, evidence (a short quote from the learner\'s last message, at most 200 characters).',
    '- Call learn_progress when the stage or a concept changes; for a new concept, name what it builds on.',
    '- Your observation is your own judgement; it will later be checked against the learner\'s original words.',
  ].join('\n');
}

/** The context for the tutor at the first prompt after the block ended: recall questions and a closing line. */
export function exitRitual(block: Block): string {
  return [
    `The learning block "${block.topic}" has ended. Concept chain of this block: ${chainText(block)}.`,
    'Ask the learner three recall questions about the concepts of this block. Close with one line: where you start next time.',
    'Introduce no new concepts.',
  ].join('\n');
}

export type ReportPaths = { log: string; profile: string; topic: string; report: string };

/** The brief for the analysis agent (Haiku). Output: at most five lines. */
export function analysisPrompt(block: Block, files: ReportPaths, day: string): string {
  return [
    'You evaluate a finished learning block. Write in the language of the learner\'s prompts.',
    '',
    `Block id: ${block.blockId}. Topic: ${block.topic}. Period: ${stampOf(block.startedAt)} to ${stampOf(block.endsAt)}.`,
    '',
    'Read first:',
    `1. The log of this block: ${files.log}. Evaluate only lines with this blockId. "type":"prompt" are the learner's original inputs. "type":"observation" and "type":"progress" come from the tutor.`,
    `2. The learner profile: ${files.profile}.`,
    `3. The concept state of the topic: ${files.topic}.`,
    '4. Earlier block reports in the reports folder next to the log, if any.',
    '',
    'Tasks:',
    '- Check every tutor observation against the original prompt it quotes (evidence). State explicitly where an observation looks wrong or biased, e.g. "understood" although the learner asked a follow-up question.',
    '- Name patterns that recur across blocks, and what works.',
    `- Update ${files.profile}: the section between the markers summary:start and summary:end (at most 15 lines), plus "What works" and "Recurring problems". Keep the frontmatter, set last_checked to ${day}.`,
    `- Update ${files.topic} the same way (create it if it is missing, with frontmatter like the profile): concept state, summary, open misconceptions with next check.`,
    `- Write the report to ${files.report} (short: course of the block, findings, cross-check, open points).`,
    '- Re-read a file before writing it if it may have changed. Write only the three files named above.',
    '- Do not carry over secrets or sensitive personal data.',
    '',
    'Answer: at most five lines of summary.',
  ].join('\n');
}
