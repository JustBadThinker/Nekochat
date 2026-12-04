import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import {
  computeWordRevealStep,
  extractLiveThinkAndVisible,
  liveStreamStore,
  LiveStreamSnapshot,
  splitStreamingParagraphs,
} from '../utils/streamingBuffer';

interface CommittedParagraphProps {
  text: string;
  isUser: boolean;
  isNovel: boolean;
  formatKey: string;
  renderParagraph: (text: string, isUser: boolean, isNovel: boolean) => React.ReactNode;
}

const CommittedParagraph = React.memo(
  function CommittedParagraphInner({
    text,
    isUser,
    isNovel,
    renderParagraph,
  }: CommittedParagraphProps) {
    return <View>{renderParagraph(text, isUser, isNovel)}</View>;
  },
  (prev, next) =>
    prev.text === next.text &&
    prev.isUser === next.isUser &&
    prev.isNovel === next.isNovel &&
    prev.formatKey === next.formatKey &&
    prev.renderParagraph === next.renderParagraph
);

interface StreamingMessageBodyProps {
  messageId: string;
  isStreamingTarget: boolean;
  isUser: boolean;
  isNovel: boolean;
  formatKey: string;
  waitingTextStyle: any;
  renderParagraph: (text: string, isUser: boolean, isNovel: boolean) => React.ReactNode;
  onStreamGrowth?: () => void;
}

const REVEAL_STEP_MS = 28;
const GROWTH_CALLBACK_THROTTLE_MS = 60;

/**
 * Isolated streaming message body leaf. Subscribes directly to `liveStreamStore`
 * and reveals incoming tokens smoothly word-by-word while keeping completed paragraphs
 * memoized, preventing full ChatRoomScreen re-renders on every SSE chunk.
 */
export const StreamingMessageBody = React.memo(function StreamingMessageBody({
  messageId,
  isStreamingTarget,
  isUser,
  isNovel,
  formatKey,
  waitingTextStyle,
  renderParagraph,
  onStreamGrowth,
}: StreamingMessageBodyProps) {
  const initialSnap = liveStreamStore.getSnapshot();
  const initialVisible =
    isStreamingTarget && initialSnap.active && initialSnap.messageId === messageId
      ? extractLiveThinkAndVisible(initialSnap.rawText).visible
      : '';
  const initialRevealedCount =
    isStreamingTarget && initialSnap.active && initialSnap.messageId === messageId
      ? initialSnap.initialVisibleLen
      : 0;

  const [targetVisible, setTargetVisible] = useState<string>(initialVisible);
  const [revealedCount, setRevealedCount] = useState<number>(initialRevealedCount);

  const targetVisibleRef = useRef<string>(initialVisible);
  const revealedCountRef = useRef<number>(initialRevealedCount);
  const lastStartSeqRef = useRef<number>(
    initialSnap.messageId === messageId ? initialSnap.startSeq : -1
  );
  const rafIdRef = useRef<number | null>(null);
  const lastStepTsRef = useRef<number>(0);
  const lastGrowthTsRef = useRef<number>(0);
  const onStreamGrowthRef = useRef(onStreamGrowth);
  onStreamGrowthRef.current = onStreamGrowth;

  useEffect(() => {
    if (!isStreamingTarget) {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      return;
    }

    const scheduleRevealTick = () => {
      if (rafIdRef.current !== null) return;
      if (revealedCountRef.current >= targetVisibleRef.current.length) return;

      const step = (ts: number) => {
        rafIdRef.current = null;
        const target = targetVisibleRef.current;
        const current = revealedCountRef.current;
        if (current >= target.length) return;

        if (lastStepTsRef.current === 0 || ts - lastStepTsRef.current >= REVEAL_STEP_MS) {
          lastStepTsRef.current = ts;
          const next = computeWordRevealStep(current, target);
          if (next !== current) {
            revealedCountRef.current = next;
            setRevealedCount(next);

            if (ts - lastGrowthTsRef.current >= GROWTH_CALLBACK_THROTTLE_MS) {
              lastGrowthTsRef.current = ts;
              onStreamGrowthRef.current?.();
            }
          }
        }

        if (revealedCountRef.current < targetVisibleRef.current.length) {
          rafIdRef.current = requestAnimationFrame(step);
        }
      };

      rafIdRef.current = requestAnimationFrame(step);
    };

    const applySnapshot = (snap: LiveStreamSnapshot) => {
      if (!snap.active || snap.messageId !== messageId) return;
      const { visible } = extractLiveThinkAndVisible(snap.rawText);

      if (snap.startSeq !== lastStartSeqRef.current) {
        lastStartSeqRef.current = snap.startSeq;
        lastStepTsRef.current = 0;
        const baseRevealed = Math.min(visible.length, snap.initialVisibleLen);
        revealedCountRef.current = baseRevealed;
        setRevealedCount(baseRevealed);
      }

      if (targetVisibleRef.current !== visible) {
        targetVisibleRef.current = visible;
        setTargetVisible(visible);
        if (visible.length < revealedCountRef.current) {
          revealedCountRef.current = visible.length;
          setRevealedCount(visible.length);
        }
      }

      scheduleRevealTick();
    };

    const currentSnap = liveStreamStore.getSnapshot();
    if (currentSnap.active && currentSnap.messageId === messageId) {
      applySnapshot(currentSnap);
    }

    const unsubscribe = liveStreamStore.subscribe(messageId, applySnapshot);

    return () => {
      unsubscribe();
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [isStreamingTarget, messageId]);

  const revealedSlice =
    revealedCount > 0 ? targetVisible.slice(0, Math.min(revealedCount, targetVisible.length)) : '';
  const trimmedSlice = revealedSlice.trim();
  const isWaiting = trimmedSlice === '' || trimmedSlice === '...';

  if (isWaiting) {
    return <Text style={waitingTextStyle}>Writing...</Text>;
  }

  const { committed, active } = splitStreamingParagraphs(revealedSlice);

  if (committed.length === 0) {
    return <>{renderParagraph(active, isUser, isNovel)}</>;
  }

  return (
    <View style={{ gap: 8 }}>
      {committed.map((para, idx) => (
        <CommittedParagraph
          key={`p-${idx}`}
          text={para}
          isUser={isUser}
          isNovel={isNovel}
          formatKey={formatKey}
          renderParagraph={renderParagraph}
        />
      ))}
      {active.length > 0 ? (
        <View>{renderParagraph(active, isUser, isNovel)}</View>
      ) : null}
    </View>
  );
});
