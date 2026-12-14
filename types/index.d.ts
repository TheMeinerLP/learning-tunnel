// State contract of the learning-tunnel mod: data types and the $.state values under the mod's name.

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
  agentId: string | null;
  analysis: 'none' | 'pending' | 'done' | 'failed';
  summary: string | null;
};

/** The view of the cockpit, drawn by the pane. */
export type TunnelView = {
  topic: string;
  goal: string | null;
  endsAt: number;
  stage: string;
  chain: ChainItem[];
  parked: number;
  parkedLast: string[];
  isEnded: boolean;
  summary: string | null;
};

declare module 'claude-code' {
  interface PluginState {
    'learning-tunnel': {
      view: TunnelView | null;
    };
  }
}
