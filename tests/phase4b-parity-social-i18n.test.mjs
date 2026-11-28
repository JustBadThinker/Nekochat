import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';

const asyncStorageStore = new Map();

const STUB_MODULES = {
  'react-native': `
    export const Platform = { OS: 'web', select: (o) => o?.web ?? o?.default };
  `,
  '@react-native-async-storage/async-storage': `
    const store = globalThis.__nekoPhase4bStore;
    export default {
      getItem: async (k) => (store.has(k) ? store.get(k) : null),
      setItem: async (k, v) => { store.set(k, v); },
      removeItem: async (k) => { store.delete(k); },
    };
  `,
  'expo-secure-store': `
    export const isAvailableAsync = async () => false;
    export const getItemAsync = async () => null;
    export const setItemAsync = async () => {};
    export const deleteItemAsync = async () => {};
  `,
  './sqliteDatabase': `
    export class SqliteConversationRepository {}
    export const getSqliteConversationRepository = async () => null;
  `,
};

globalThis.__nekoPhase4bStore = asyncStorageStore;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (STUB_MODULES[specifier]) {
      return { url: `neko-stub4b:${specifier}`, shortCircuit: true };
    }
    if (
      specifier.startsWith('.') &&
      !/\.[cm]?[jt]sx?$/.test(specifier) &&
      (!context.parentURL || !context.parentURL.includes('node_modules'))
    ) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        try {
          return nextResolve(`${specifier}/index.ts`, context);
        } catch {
          return nextResolve(specifier, context);
        }
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('neko-stub4b:')) {
      const name = url.slice('neko-stub4b:'.length);
      return { format: 'module', source: STUB_MODULES[name], shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const { storageService } = await import('../src/services/storageService.ts');
const { redactSensitiveStorageValue } = await import('../src/services/memoryRecall.ts');
const { TRANSLATIONS } = await import('../src/i18n/translations.ts');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('P4.4: branchConversation works in pure-JS Web mode when SQLite repo is unavailable', async () => {
  asyncStorageStore.clear();
  const baseConv = {
    id: 'conv_web_1',
    characterId: 'char_1',
    personaId: 'per_1',
    title: 'Main Timeline',
    messages: [
      { id: 'm1', characterId: 'char_1', role: 'assistant', sender: 'character', content: 'Hello', timestamp: 1 },
      { id: 'm2', characterId: 'char_1', role: 'user', sender: 'user', content: 'Hi', timestamp: 2 },
      { id: 'm3', characterId: 'char_1', role: 'assistant', sender: 'character', content: 'Future turn', timestamp: 3 },
    ],
    createdAt: '2026-11-29T00:00:00.000Z',
    updatedAt: '2026-11-29T00:00:00.000Z',
  };
  await storageService.saveConversations([baseConv]);

  const branched = await storageService.branchConversation({
    sourceConversationId: 'conv_web_1',
    characterId: 'char_1',
    branchMessageId: 'm2',
    title: 'Web Branch',
  });
  assert.ok(branched);
  assert.equal(branched.branchTurnIndex, 1);
  assert.equal(branched.sourceMessageCount, 3);
  assert.equal(branched.conversation.parentConversationId, 'conv_web_1');
  assert.equal(branched.conversation.messages.length, 2);
  assert.equal(branched.conversation.messages[1].id, 'm2');
});

test('P4.4: redactSensitiveStorageValue masks Groq/xAI/HuggingFace keys and emails', () => {
  const raw = JSON.stringify({
    groqKey: 'gsk_1234567890abcdef',
    note: 'Contact dev@nekochat.app using xai-secretkey999 or hf_abcdef12345678',
    userEmail: 'alice@example.com',
  });
  const redacted = redactSensitiveStorageValue('debug_payload', raw);
  assert.ok(!redacted.includes('gsk_1234567890abcdef'));
  assert.ok(!redacted.includes('xai-secretkey999'));
  assert.ok(!redacted.includes('hf_abcdef12345678'));
  assert.ok(!redacted.includes('dev@nekochat.app'));
  assert.ok(!redacted.includes('alice@example.com'));
});

test('P4.5: toggleFollowCreator & isFollowingCreator normalize handles case-insensitively', async () => {
  asyncStorageStore.clear();
  assert.equal(await storageService.toggleFollowCreator('@Alice_Creator'), true);
  assert.equal(await storageService.isFollowingCreator('alice_creator'), true);
  assert.equal(await storageService.toggleFollowCreator('alice_creator'), false);
  assert.equal(await storageService.isFollowingCreator('@Alice_Creator'), false);
});

test('P4.6: TRANSLATIONS have matching keys across en/ja/fr/id with zero unused TranslationKeys', async () => {
  const enKeys = Object.keys(TRANSLATIONS.en).sort();
  for (const lang of ['ja', 'fr', 'id']) {
    assert.deepEqual(Object.keys(TRANSLATIONS[lang]).sort(), enKeys);
  }

  const walk = async dir => {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const out = [];
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        out.push(...(await walk(full)));
      } else if (/\.(ts|tsx)$/.test(ent.name) && !full.endsWith('translations.ts')) {
        out.push(full);
      }
    }
    return out;
  };
  const files = [...(await walk(path.join(ROOT, 'src'))), path.join(ROOT, 'App.tsx')];
  const contents = (await Promise.all(files.map(f => fs.readFile(f, 'utf8')))).join('\n');
  const unused = enKeys.filter(k => !contents.includes(`'${k}'`) && !contents.includes(`"${k}"`));
  assert.deepEqual(unused, []);
});

test('P4.4–P4.6 source invariants across ChatRoom, Composer, UI widgets, Card, Discover & Catalog', async () => {
  const [chatSrc, composerSrc, switchSrc, sheetSrc, fidgetSrc, appSrc, cardSrc, discoverSrc, catalogSrc] =
    await Promise.all([
      fs.readFile(path.join(ROOT, 'src/screens/ChatRoomScreen.tsx'), 'utf8'),
      fs.readFile(path.join(ROOT, 'src/components/ChatComposerBar.tsx'), 'utf8'),
      fs.readFile(path.join(ROOT, 'src/components/NekoSwitch.tsx'), 'utf8'),
      fs.readFile(path.join(ROOT, 'src/components/BottomSheetModal.tsx'), 'utf8'),
      fs.readFile(path.join(ROOT, 'src/components/InlineWaitFidget.tsx'), 'utf8'),
      fs.readFile(path.join(ROOT, 'App.tsx'), 'utf8'),
      fs.readFile(path.join(ROOT, 'src/components/CommunityCharacterCard.tsx'), 'utf8'),
      fs.readFile(path.join(ROOT, 'src/screens/DiscoverScreen.tsx'), 'utf8'),
      fs.readFile(path.join(ROOT, 'src/services/communityCatalogService.ts'), 'utf8'),
    ]);

  assert.doesNotMatch(chatSrc, /navigator\.clipboard/);
  assert.match(chatSrc, /key: 'thoughts' as const/);
  assert.match(chatSrc, /setChatFontFamily\('default'\)/);
  assert.match(composerSrc, /key === 'Enter' && !shift/);
  assert.match(switchSrc, /const travel = isIos \? 18 : 20/);
  assert.match(sheetSrc, /if \(!visible && !internalVisible\)/);
  assert.match(fidgetSrc, /if \(gameMode === 'dino'\) return;/);
  assert.match(appSrc, /activeSkinTokens\.dockConfig\?\.blur/);

  assert.doesNotMatch(cardSrc, /isLikedProp \?\? isBookmarked/);
  assert.match(discoverSrc, /Creators from loaded catalog results/);
  assert.doesNotMatch(catalogSrc, /Jalankan 'npm run proxy'/);
});
