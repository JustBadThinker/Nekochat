import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  clearPasscodeLockoutState,
  hashPasscode,
  isHashedPasscode,
  loadPasscodeLockoutState,
  PASSCODE_LOCKOUT_STORE_KEY,
  savePasscodeLockoutState,
  verifyPasscode,
} from '../src/services/passcodeService.ts';
import { inferOnboardingProviderInit } from '../src/utils/onboardingInit.ts';
import {
  rankCandidatesForAlgorithmPick,
  sliceRotatingCreatorBatch,
} from '../src/services/notificationLogic.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function createMemStorage() {
  const map = new Map();
  return {
    map,
    getItem: async key => (map.has(key) ? map.get(key) : null),
    setItem: async (key, value) => {
      map.set(key, value);
    },
    removeItem: async key => {
      map.delete(key);
    },
  };
}

test('P4.1: hashPasscode uses pbkdf2_v2, verifies pbkdf2_v1, and rejects missing CSPRNG', () => {
  const h2 = hashPasscode('2580');
  assert.ok(h2.startsWith('pbkdf2_v2$'));
  assert.equal(isHashedPasscode(h2), true);
  assert.equal(verifyPasscode('2580', h2), true);
  assert.equal(verifyPasscode('1111', h2), false);

  // Also accepts legacy pbkdf2_v1 verifier format (isHashedPasscode)
  assert.equal(isHashedPasscode('pbkdf2_v1$abcd$1234'), true);

  // Refuses insecure Math.random fallback when crypto.getRandomValues is unavailable
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    value: undefined,
  });
  try {
    assert.throws(() => hashPasscode('2580'), /CSPRNG unavailable/i);
  } finally {
    if (desc) {
      Object.defineProperty(globalThis, 'crypto', desc);
    }
  }
});

test('P4.1: persisted passcode lockout survives reload, resets expired cooldown, and clears on unlock', async () => {
  const storage = createMemStorage();
  const future = Date.now() + 30_000;
  await savePasscodeLockoutState({ failedAttempts: 5, lockoutUntilMs: future }, storage);

  const loadedActive = await loadPasscodeLockoutState(storage, future - 5_000);
  assert.equal(loadedActive.failedAttempts, 5);
  assert.equal(loadedActive.lockoutUntilMs, future);

  const loadedExpired = await loadPasscodeLockoutState(storage, future + 1_000);
  assert.equal(loadedExpired.failedAttempts, 5);
  assert.equal(loadedExpired.lockoutUntilMs, 0);

  await clearPasscodeLockoutState(storage);
  assert.equal(storage.map.has(PASSCODE_LOCKOUT_STORE_KEY), false);
});

test('P4.2: inferOnboardingProviderInit preserves openrouter, openai, and custom presets cleanly', () => {
  const openRouter = inferOnboardingProviderInit({
    providerType: 'openrouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    apiKey: 'sk-or-test',
    model: 'deepseek/deepseek-r1',
  });
  assert.equal(openRouter.provMode, 'openrouter');
  assert.equal(openRouter.apiKey, 'sk-or-test');
  assert.equal(openRouter.modelId, 'deepseek/deepseek-r1');

  const localCustom = inferOnboardingProviderInit({
    providerType: 'custom',
    customEndpoint: 'http://192.168.1.50:11434/v1',
    model: 'llama3.2',
  });
  assert.equal(localCustom.provMode, 'custom');
  assert.equal(localCustom.customPreset, 'local');
  assert.equal(localCustom.endpoint, 'http://192.168.1.50:11434/v1');
});

test('P4.3: rankCandidatesForAlgorithmPick uses taste scores & sliceRotatingCreatorBatch wraps past 8 creators', () => {
  const candidates = [
    { id: 'c1', name: 'Generic', contentRating: 'SFW', tags: ['action'] },
    { id: 'c2', name: 'SpicyTop', contentRating: 'NSFW', tags: ['fantasy'] },
    { id: 'c3', name: 'TasteMatch', contentRating: 'SFW', tags: ['fantasy', 'cozy'] },
  ];
  const scoreMap = { c1: 10, c2: 99, c3: 80 };
  const discreetPick = rankCandidatesForAlgorithmPick(
    candidates,
    c => ({ score: scoreMap[c.id] || 0 }),
    true
  );
  assert.equal(discreetPick?.id, 'c3');

  const fullPick = rankCandidatesForAlgorithmPick(
    candidates,
    c => ({ score: scoreMap[c.id] || 0 }),
    false
  );
  assert.equal(fullPick?.id, 'c2');

  const creators = Array.from({ length: 12 }, (_, i) => `creator_${i + 1}`);
  const firstRun = sliceRotatingCreatorBatch(creators, 0, 8);
  assert.equal(firstRun.batch.length, 8);
  assert.equal(firstRun.batch[0], 'creator_1');
  assert.equal(firstRun.nextCursor, 8);

  const secondRun = sliceRotatingCreatorBatch(creators, firstRun.nextCursor, 8);
  assert.equal(secondRun.batch.length, 8);
  assert.deepEqual(secondRun.batch.slice(0, 4), ['creator_9', 'creator_10', 'creator_11', 'creator_12']);
  assert.deepEqual(secondRun.batch.slice(4), ['creator_1', 'creator_2', 'creator_3', 'creator_4']);
  assert.equal(secondRun.nextCursor, 4);
});

test('P4.1–P4.3 source invariants across App, PasscodeGate, Settings, Onboarding, Discover, Notifications, Inbox & Stories', async () => {
  const [appSrc, gateSrc, settingsSrc, onbSrc, discoverSrc, notifSrc, inboxSrc, storySrc] =
    await Promise.all([
      fs.readFile(path.join(ROOT, 'App.tsx'), 'utf8'),
      fs.readFile(path.join(ROOT, 'src/components/PasscodeGate.tsx'), 'utf8'),
      fs.readFile(path.join(ROOT, 'src/screens/SettingsScreen.tsx'), 'utf8'),
      fs.readFile(path.join(ROOT, 'src/components/OnboardingFlow.tsx'), 'utf8'),
      fs.readFile(path.join(ROOT, 'src/screens/DiscoverScreen.tsx'), 'utf8'),
      fs.readFile(path.join(ROOT, 'src/services/notificationService.ts'), 'utf8'),
      fs.readFile(path.join(ROOT, 'src/components/ActivityInboxModal.tsx'), 'utf8'),
      fs.readFile(path.join(ROOT, 'src/components/StoryViewerModal.tsx'), 'utf8'),
    ]);

  assert.match(gateSrc, /loadPasscodeLockoutState/);
  assert.match(gateSrc, /savePasscodeLockoutState/);
  assert.match(gateSrc, /clearPasscodeLockoutState/);

  assert.match(settingsSrc, /passcodeCurrentPinDraft/);
  assert.match(settingsSrc, /verifyPasscode/);
  assert.match(settingsSrc, /if \(!denied\)/);

  assert.match(appSrc, /isPasscodeLockedRef/);
  assert.match(appSrc, /pendingNotificationResponseRef/);
  assert.match(appSrc, /if \(backgroundedAtRef\.current === null\)/);
  assert.match(appSrc, /clearDropsInbox/);

  assert.match(onbSrc, /openSafeExternalUrl/);
  assert.match(onbSrc, /ageConfirmed: Boolean\(ageConfirmed\)/);
  assert.doesNotMatch(onbSrc, /Linking\.openURL/);

  assert.match(discoverSrc, /18\+ Content Confirmation/);
  assert.match(discoverSrc, /ageConfirmed: true/);

  assert.match(notifSrc, /buildUserTasteProfile/);
  assert.match(notifSrc, /sliceRotatingCreatorBatch/);
  assert.match(notifSrc, /source: 'chub'/);

  assert.match(inboxSrc, /Clear All/);
  assert.match(storySrc, /progressAnim/);
  assert.match(storySrc, /setIsPaused\(true\)/);
});
