import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildTasteProfileFromInputs,
  createEmptyTasteState,
  isCharacterExplicitlyFemale,
  isCharacterExplicitlyMale,
  normalizeCandidateNameKey,
  scoreCandidateWithTaste,
} from '../src/services/tasteEngineLogic.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// ============================================================================
// P2.7 — Taste Engine Logic Unit Tests
// ============================================================================

test('P2.7: normalizeCandidateNameKey preserves Unicode/CJK names instead of empty string', () => {
  assert.equal(normalizeCandidateNameKey('白雪姫'), '白雪姫');
  assert.equal(normalizeCandidateNameKey('Élodie-Marie'), 'élodiemarie');
  assert.equal(normalizeCandidateNameKey('  Aria  '), 'aria');
});

test('P2.7: single third-party pronoun mention does not misclassify character gender', () => {
  const neutralBot = {
    id: 'n1',
    name: 'Shadow Guild',
    tags: ['fantasy', 'rpg'],
    shortDescription: 'A secret guild formed after his brother vanished into the rift.',
  };
  assert.equal(isCharacterExplicitlyMale(neutralBot), false);
  assert.equal(isCharacterExplicitlyFemale(neutralBot), false);

  const stronglyMaleBot = {
    id: 'm1',
    name: 'Captain Rowan',
    tags: ['fantasy'],
    shortDescription: 'He guards the border and never lowers his blade around strangers.',
  };
  assert.equal(isCharacterExplicitlyMale(stronglyMaleBot), true);
  assert.equal(isCharacterExplicitlyFemale(stronglyMaleBot), false);
});

test('P2.7: dual-gender tagged card credits both femaleInteractions and maleInteractions', () => {
  const profile = buildTasteProfileFromInputs({
    state: createEmptyTasteState(),
    activeChats: [
      {
        id: 'dual-1',
        name: 'Royal Twins',
        tags: ['female', 'male', 'royalty'],
      },
    ],
    conversations: [],
    likedIdsCount: 0,
    followedCreators: [],
  });
  assert.ok(profile.femaleInteractions >= 2);
  assert.ok(profile.maleInteractions >= 2);
});

test('P2.7: scoreCandidateWithTaste uses candidate.creator fallback and honors ignoreGenderBlock', () => {
  const femaleProfile = buildTasteProfileFromInputs({
    state: { ...createEmptyTasteState(), genderFocus: 'female' },
    activeChats: [],
    conversations: [],
    likedIdsCount: 0,
    followedCreators: ['localhero'],
  });
  const maleCard = {
    id: 'm_2',
    name: 'Knight Lucas',
    creator: '@LocalHero',
    tags: ['male', 'knight'],
  };

  const blocked = scoreCandidateWithTaste({
    candidate: maleCard,
    profile: femaleProfile,
    followedCreators: new Set(['localhero']),
  });
  assert.equal(blocked.blocked, true);

  const explicitOverride = scoreCandidateWithTaste({
    candidate: maleCard,
    profile: femaleProfile,
    followedCreators: new Set(['localhero']),
    ignoreGenderBlock: true,
  });
  assert.equal(explicitOverride.blocked, false);
  assert.ok(explicitOverride.reasons.includes('Creator you follow'));
});

// ============================================================================
// P2.5–P2.7 — Discover, Catalog, Modal & TinderDeck Source Regressions
// ============================================================================

test('P2.5-P2.7 source regressions: UI & service fixes are wired cleanly', async () => {
  const [modalSrc, cardSrc, drawerSrc, catalogSrc, matchSrc, deckSrc, discoverSrc] = await Promise.all([
    fs.readFile(path.join(ROOT, 'src/components/CommunityCharacterModal.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/components/CommunityCharacterCard.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/components/TagFilterDrawerModal.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/services/communityCatalogService.ts'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/services/matchAlgorithmService.ts'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/components/TinderDeck.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/DiscoverScreen.tsx'), 'utf8'),
  ]);

  // P2.5
  assert.match(modalSrc, /isCardNsfw &&/);
  assert.ok(!modalSrc.includes(': 2200'));
  assert.ok(!modalSrc.includes(': 5;'));
  assert.match(modalSrc, /isCreatorVerified &&/);
  assert.match(modalSrc, /\^chub\[-_\]/);
  assert.match(cardSrc, /setImgError\(false\)/);
  assert.match(cardSrc, /callbacksRef/);
  assert.match(cardSrc, /creatorVerified/);

  // P2.6
  assert.match(drawerSrc, /color=\{palette\.bgDark\}/);
  assert.match(drawerSrc, /matchingCount/);
  assert.match(catalogSrc, /Platform\.OS !== 'web'/);
  assert.match(catalogSrc, /filter\(t => t && t !== 'all' && t !== 'any'\)/);
  assert.match(catalogSrc, /hasMore:\s*!exhausted/);
  assert.match(catalogSrc, /rawList\.length < batchSize/);
  assert.match(discoverSrc, /useState<boolean>\(true\)/);
  assert.ok(!discoverSrc.includes('communityCharacters.slice(0, 4)'));
  assert.match(discoverSrc, /librarySubTab,/);

  // P2.7
  assert.match(matchSrc, /currentPageByKey/);
  assert.match(matchSrc, /isFetchingByKey/);
  assert.match(matchSrc, /ignoreGenderBlock:\s*hasExplicitGenderFilter/);
  assert.match(matchSrc, /unmarkSeen/);
  assert.match(deckSrc, /useWindowDimensions/);
  assert.match(deckSrc, /failsafeTimerRef/);
  assert.ok(!deckSrc.includes('affinityScore: 88'));
  assert.ok(!deckSrc.includes('affinityScore: 85'));
  assert.ok(!deckSrc.includes('currentCharacter.affinityScore || 85'));
});
