import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWordRevealStep,
  createLiveStreamStore,
  extractLiveThinkAndVisible,
  splitStreamingParagraphs,
} from '../src/utils/streamingBuffer.ts';

test('extractLiveThinkAndVisible separates closed, unclosed, and partial <think> fragments cleanly', () => {
  const closed = extractLiveThinkAndVisible('<think>Planning scene beat.</think>\n\n*She looks up.* "Ready?"');
  assert.equal(closed.thought, 'Planning scene beat.');
  assert.equal(closed.visible, '*She looks up.* "Ready?"');
  assert.equal(closed.isWaitingPlaceholder, false);

  const thinking = extractLiveThinkAndVisible('<think>Still reasoning about her reply...');
  assert.equal(thinking.thought, 'Still reasoning about her reply...');
  assert.equal(thinking.visible, '');
  assert.equal(thinking.isWaitingPlaceholder, true);

  const partialFrag = extractLiveThinkAndVisible('*She pauses.* <thi');
  assert.equal(partialFrag.visible, '*She pauses.* ');
  assert.equal(partialFrag.isWaitingPlaceholder, false);

  assert.equal(extractLiveThinkAndVisible('...').isWaitingPlaceholder, true);
  assert.equal(extractLiveThinkAndVisible('').isWaitingPlaceholder, true);
});

test('splitStreamingParagraphs freezes completed paragraphs and keeps only trailing paragraph active', () => {
  const single = splitStreamingParagraphs('First paragraph still typing...');
  assert.deepEqual(single.committed, []);
  assert.equal(single.active, 'First paragraph still typing...');

  const multi = splitStreamingParagraphs('First complete paragraph.\n\nSecond complete paragraph.\n\nThird active');
  assert.deepEqual(multi.committed, [
    'First complete paragraph.',
    'Second complete paragraph.',
  ]);
  assert.equal(multi.active, 'Third active');
});

test('computeWordRevealStep advances on word boundaries and accelerates on large bursts', () => {
  const shortText = 'Hello brave new world today';
  const step1 = computeWordRevealStep(0, shortText);
  assert.equal(shortText.slice(0, step1), 'Hello brave ');
  const step2 = computeWordRevealStep(step1, shortText);
  assert.equal(shortText.slice(0, step2), 'Hello brave new world ');

  const burstText = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ');
  const burstStep = computeWordRevealStep(0, burstText);
  const wordsAdvanced = burstText.slice(0, burstStep).trim().split(/\s+/).length;
  assert.equal(wordsAdvanced, 10);

  const cjkText = 'これは日本語の長い連続したテスト文字列です';
  const cjkStep = computeWordRevealStep(0, cjkText);
  assert.ok(cjkStep > 0 && cjkStep < cjkText.length);
});

test('createLiveStreamStore preserves initial length on continue, isolates subscribers, and drops stale epochs', () => {
  const store = createLiveStreamStore();
  const seenA = [];
  const seenB = [];
  const unsubA = store.subscribe('msg-a', s => seenA.push(s.rawText));
  const unsubB = store.subscribe('msg-b', s => seenB.push(s.rawText));

  store.start('msg-a', 1, 'Existing intro.');
  assert.equal(store.getSnapshot().initialVisibleLen, 'Existing intro.'.length);

  store.update('msg-a', 1, 'Existing intro. Added words.');
  store.update('msg-a', 999, 'Should ignore stale epoch');
  store.update('msg-b', 1, 'Wrong message id');

  assert.deepEqual(seenA, ['Existing intro.', 'Existing intro. Added words.']);
  assert.deepEqual(seenB, []);

  store.stop('msg-a');
  assert.equal(store.getSnapshot().active, false);
  unsubA();
  unsubB();
});
