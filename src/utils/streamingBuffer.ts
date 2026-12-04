/**
 * Pure, runtime-agnostic streaming text buffer, <think> extractor, paragraph splitter,
 * adaptive word-reveal stepper, and isolated subscription store for smooth chat streaming.
 */

export interface LiveThinkAndVisibleResult {
  thought: string;
  visible: string;
  isWaitingPlaceholder: boolean;
}

export interface SplitParagraphsResult {
  committed: string[];
  active: string;
}

export interface LiveStreamSnapshot {
  messageId: string | null;
  sessionEpoch: number;
  startSeq: number;
  rawText: string;
  initialVisibleLen: number;
  active: boolean;
}

const CLOSED_THINK_RE = /<think>([\s\S]*?)<\/think>/gi;
const UNCLOSED_THINK_RE = /<think>([\s\S]*)$/i;
const PARTIAL_TRAILING_THINK_TAG_RE = /<\/?t(?:h(?:i(?:n(?:k)?)?)?)?$/i;
const DENSE_SCRIPT_CHAR_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\u0e00-\u0e7f]/;

/**
 * Extracts closed and trailing unclosed `<think>` sections while stripping `<think>`
 * blocks and partial trailing `<thi...` fragments from visible text.
 */
export function extractLiveThinkAndVisible(raw: string): LiveThinkAndVisibleResult {
  const source = String(raw || '');
  const thoughts: string[] = [];

  let stripped = source.replace(CLOSED_THINK_RE, (_match, inner: string) => {
    const trimmed = String(inner || '').trim();
    if (trimmed) thoughts.push(trimmed);
    return '';
  });

  const unclosedMatch = stripped.match(UNCLOSED_THINK_RE);
  if (unclosedMatch) {
    const trimmed = String(unclosedMatch[1] || '').trim();
    if (trimmed) thoughts.push(trimmed);
    stripped = stripped.slice(0, unclosedMatch.index);
  }

  // Strip unmatched orphan closing tags or partial trailing "<t..." / "</thi..." tokens.
  stripped = stripped
    .replace(/<\/think>/gi, '')
    .replace(PARTIAL_TRAILING_THINK_TAG_RE, '')
    .replace(/^\s+/, '');

  const trimmedVisible = stripped.trim();
  const isWaitingPlaceholder = trimmedVisible === '' || trimmedVisible === '...';

  return {
    thought: thoughts.join('\n\n'),
    visible: stripped,
    isWaitingPlaceholder,
  };
}

/**
 * Splits streamed text into completed immutable paragraphs and the active trailing paragraph.
 */
export function splitStreamingParagraphs(visible: string): SplitParagraphsResult {
  const text = String(visible || '');
  if (!/\n{2,}/.test(text)) {
    return { committed: [], active: text };
  }
  const parts = text.split(/\n{2,}/);
  const active = parts[parts.length - 1] ?? '';
  const committed = parts.slice(0, -1).filter(p => p.length > 0);
  return { committed, active };
}

/**
 * Advances `currentChars` smoothly on word/space boundaries (with CJK sub-run capping)
 * and accelerates automatically when buffered SSE bursts grow ahead.
 */
export function computeWordRevealStep(currentChars: number, targetText: string): number {
  const len = targetText.length;
  if (currentChars >= len) return len;

  let pos = Math.max(0, currentChars);
  const remaining = len - pos;
  const tokensToAdvance = remaining <= 45 ? 2 : remaining <= 160 ? 4 : 10;

  for (let i = 0; i < tokensToAdvance && pos < len; i++) {
    while (pos < len && /\s/.test(targetText[pos])) {
      pos++;
    }
    if (pos >= len) break;

    if (DENSE_SCRIPT_CHAR_RE.test(targetText[pos])) {
      let count = 0;
      while (
        pos < len &&
        count < 6 &&
        !/\s/.test(targetText[pos]) &&
        DENSE_SCRIPT_CHAR_RE.test(targetText[pos])
      ) {
        pos++;
        count++;
      }
      while (pos < len && /[ \t]/.test(targetText[pos])) {
        pos++;
      }
    } else {
      const start = pos;
      let nonSpace = 0;
      while (pos < len && !/\s/.test(targetText[pos]) && nonSpace < 24) {
        pos++;
        nonSpace++;
      }
      if (pos === start) {
        pos++;
      }
      while (pos < len && /[ \t]/.test(targetText[pos])) {
        pos++;
      }
    }
  }

  if (pos <= currentChars && currentChars < len) {
    return currentChars + 1;
  }
  return Math.min(len, pos);
}

export type LiveStreamListener = (snapshot: LiveStreamSnapshot) => void;

export interface LiveStreamStore {
  start: (messageId: string, sessionEpoch: number, initialText?: string) => void;
  update: (messageId: string, sessionEpoch: number, nextRawText: string) => void;
  stop: (messageId?: string) => void;
  getSnapshot: () => LiveStreamSnapshot;
  subscribe: (messageId: string, listener: LiveStreamListener) => () => void;
}

export function createLiveStreamStore(): LiveStreamStore {
  let snapshot: LiveStreamSnapshot = {
    messageId: null,
    sessionEpoch: 0,
    startSeq: 0,
    rawText: '',
    initialVisibleLen: 0,
    active: false,
  };
  let seq = 0;
  const listenersByMessage = new Map<string, Set<LiveStreamListener>>();

  const emitFor = (messageId: string | null) => {
    if (!messageId) return;
    const set = listenersByMessage.get(messageId);
    if (!set || set.size === 0) return;
    for (const listener of Array.from(set)) {
      listener(snapshot);
    }
  };

  return {
    start(messageId: string, sessionEpoch: number, initialText = '') {
      const prevMessageId = snapshot.messageId;
      const initialVisibleLen = extractLiveThinkAndVisible(initialText).visible.length;
      seq += 1;
      snapshot = {
        messageId,
        sessionEpoch,
        startSeq: seq,
        rawText: initialText,
        initialVisibleLen,
        active: true,
      };
      if (prevMessageId && prevMessageId !== messageId) {
        emitFor(prevMessageId);
      }
      emitFor(messageId);
    },

    update(messageId: string, sessionEpoch: number, nextRawText: string) {
      if (!snapshot.active) return;
      if (snapshot.messageId !== messageId || snapshot.sessionEpoch !== sessionEpoch) return;
      if (snapshot.rawText === nextRawText) return;
      snapshot = {
        ...snapshot,
        rawText: nextRawText,
      };
      emitFor(messageId);
    },

    stop(messageId?: string) {
      if (!snapshot.active && !snapshot.messageId) return;
      if (messageId && snapshot.messageId !== messageId) return;
      const targetId = snapshot.messageId;
      snapshot = {
        messageId: null,
        sessionEpoch: snapshot.sessionEpoch,
        startSeq: snapshot.startSeq,
        rawText: '',
        initialVisibleLen: 0,
        active: false,
      };
      emitFor(targetId);
    },

    getSnapshot() {
      return snapshot;
    },

    subscribe(messageId: string, listener: LiveStreamListener) {
      let set = listenersByMessage.get(messageId);
      if (!set) {
        set = new Set();
        listenersByMessage.set(messageId, set);
      }
      set.add(listener);
      return () => {
        const cur = listenersByMessage.get(messageId);
        if (!cur) return;
        cur.delete(listener);
        if (cur.size === 0) {
          listenersByMessage.delete(messageId);
        }
      };
    },
  };
}

export const liveStreamStore = createLiveStreamStore();
