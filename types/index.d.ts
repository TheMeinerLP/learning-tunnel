// State contract of the learning-tunnel mod: data types and the $.state values under the mod's name.

/** The language of the user-facing texts. */
export type Lang = 'en' | 'de';

/**
 * A learning type: a preset (`code`, `concept`, `language`, `method`, `math`) or a custom slug
 * (lower case letters, digits and hyphens, at most 30 characters).
 */
export type LearningType = string;

/** One item of the review queue: due on `due` (`YYYY-MM-DD`), the ladder interval it has reached, its recall history. */
export type ReviewItem = {
  item: string;
  kind: 'fact' | 'term' | 'vocab' | 'misconception' | 'procedure';
  intervalDays: number;
  due: string;
  /** Each recall; `confidence` (1 to 5) is set when the learner rated it. */
  history: { date: string; recalled: boolean; confidence?: number }[];
};

/** The reviews file of a topic: `topics/<slug>.reviews.json`. */
export type ReviewFile = { items: ReviewItem[] };

/** One concept in the concept chain, with the concept it builds on. */
export type ChainItem = { concept: string; builds_on: string | null };

/** The block state, kept per session in $.store under `learning-tunnel:block:<sessionId>`. */
export type Block = {
  blockId: string;
  topic: string;
  slug: string;
  storageDir: string;
  goal: string | null;
  startedAt: number;
  endsAt: number;
  stage: string;
  chain: ChainItem[];
  parked: number;
  parkedLast: string[];
  lastPromptAt: number | null;
  logPath: string;
  context: string;
  isEnded: boolean;
  pendingExitRitual: boolean;
  lang: Lang;
  learningType: LearningType | null;
  /** Review items due today, counted at block start and after each recorded review. */
  reviewsDue: number;
  agentId: string | null;
  analysis: 'none' | 'pending' | 'done' | 'failed';
  summary: string | null;
};

/** The view of the cockpit, drawn by the pane. */
export type TunnelView = {
  lang: Lang;
  topic: string;
  goal: string | null;
  endsAt: number;
  stage: string;
  chain: ChainItem[];
  parked: number;
  parkedLast: string[];
  isEnded: boolean;
  summary: string | null;
  reviewsDue: number;
};

/** One cockpit bar: an axis id and its score, `null` when the axis has too little data. */
export type ScoreBar = { axis: string; score: number | null };

declare module 'claude-code' {
  interface PluginState {
    'learning-tunnel': {
      view: TunnelView | null;
      /** The eight bars of the last written profile card, in axis order. */
      bars: ScoreBar[] | null;
    };
  }
}
