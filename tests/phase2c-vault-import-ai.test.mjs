import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier.startsWith('.') &&
      !/\.[cm]?[jt]sx?$/.test(specifier) &&
      (!context.parentURL || !context.parentURL.includes('node_modules'))
    ) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  encryptVaultPayload,
  decryptVaultEnvelope,
  remapConversationForImport,
} = await import('../src/services/vaultCrypto.ts');
const {
  estimateTokensRough,
  buildTurns,
  toGeminiContents,
} = await import('../src/services/promptBudget.ts');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// ============================================================================
// P2.8 — Vault Encryption (PBKDF2-SHA256) & Conversation/Message ID Remapping
// ============================================================================

test('P2.8: vaultCrypto encrypts with PBKDF2-SHA256 salt/iv, rejects empty password, and remaps colliding message IDs', () => {
  assert.throws(() => encryptVaultPayload('{"ok":true}', ''));
  assert.throws(() => encryptVaultPayload('{"ok":true}', '   '));

  const payloadJson = JSON.stringify({ format: 'warden-vault', personas: [{ id: 'p1', name: 'Kai' }] });
  const sealed = encryptVaultPayload(payloadJson, 'MyStrongPass!99');
  assert.equal(sealed.version, 2);
  assert.equal(sealed.kdf, 'PBKDF2-SHA256');
  assert.equal(sealed.salt.length, 32);
  assert.equal(sealed.iv.length, 32);

  const decrypted = decryptVaultEnvelope(
    { ...sealed, hasCustomPassword: true },
    'MyStrongPass!99'
  );
  assert.equal(decrypted, payloadJson);

  assert.throws(() =>
    decryptVaultEnvelope({ ...sealed, hasCustomPassword: true }, 'WrongPass')
  );

  // Colliding conversation ID must regenerate message IDs + update conversationId
  const existing = new Set(['conv_1']);
  const remapped = remapConversationForImport(
    {
      id: 'conv_1',
      characterId: 'char_1',
      personaId: 'p1',
      providerId: 'prov1',
      title: 'Session',
      messages: [
        { id: 'msg_1', conversationId: 'conv_1', characterId: 'char_1', role: 'user', content: 'Hi', timestamp: 1 },
        { id: 'msg_2', conversationId: 'conv_1', characterId: 'char_1', role: 'assistant', content: 'Hello!', timestamp: 2 },
      ],
      createdAt: '',
      updatedAt: '',
    },
    existing,
    'user_local_01'
  );
  assert.notEqual(remapped.id, 'conv_1');
  assert.equal(remapped.userId, 'user_local_01');
  assert.notEqual(remapped.messages[0].id, 'msg_1');
  assert.notEqual(remapped.messages[1].id, 'msg_2');
  assert.equal(remapped.messages[0].conversationId, remapped.id);
  assert.equal(remapped.messages[1].conversationId, remapped.id);
});

// ============================================================================
// P2.10 — Prompt Budget CJK Tokens, Macro Dedupe, & Gemini Non-Empty Turns
// ============================================================================

test('P2.10: promptBudget handles CJK token weight, macro-expanded userMessage dedupe, and empty toGeminiContents', () => {
  const cjk = 'こんにちは世界今日は良い天気ですね'; // 16 kana/kanji
  const ascii = 'a'.repeat(16);
  assert.ok(estimateTokensRough(cjk) > estimateTokensRough(ascii));
  assert.equal(estimateTokensRough(ascii), 4);

  const turns = buildTurns(
    [{ id: 'm1', role: 'user', content: 'Hello Aria!' }],
    'Hello {{char}}!',
    { isContinue: false, contextLimit: 4096, reservedTokens: 512, charName: 'Aria', userName: 'Kai' }
  );
  assert.equal(turns.length, 1);

  const nonEmptyGemini = toGeminiContents([]);
  assert.equal(nonEmptyGemini.length, 1);
  assert.equal(nonEmptyGemini[0].role, 'user');
});

// ============================================================================
// P2.8–P2.11 — Source Regressions across Import, AI Provider, Vault, & UI
// ============================================================================

test('P2.8-P2.11 source regressions: Import, AI Provider, ChatsScreen, StoryViewer & BentoChatCard', async () => {
  const [importSrc, aiSrc, settingsSrc, chatsSrc, studioSrc, storySrc, bentoSrc] = await Promise.all([
    fs.readFile(path.join(ROOT, 'src/services/characterImportService.ts'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/services/aiProviderService.ts'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/SettingsScreen.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/ChatsScreen.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/UserStudioScreen.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/components/StoryViewerModal.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/components/BentoChatCard.tsx'), 'utf8'),
  ]);

  // P2.8
  assert.match(settingsSrc, /expo-clipboard/);
  assert.match(settingsSrc, /handleExportEncryptedWardenVault/);
  assert.match(settingsSrc, /inspectVaultFile/);
  assert.ok(!settingsSrc.includes('vaultJson || (await storageService.exportVaultData())'));

  // P2.9
  assert.match(importSrc, /uint8ArrayToBase64/);
  assert.match(importSrc, /c\.keyword === 'ccv3'/);
  assert.match(importSrc, /Object\.values\(rawBook\.entries\)/);
  assert.match(importSrc, /hubType === 'chub'/);
  assert.match(importSrc, /\(\?:https\?:\\\/\\\/\|data:image\\\/\)/);
  assert.match(studioSrc, /storageService\.upsertLorebook\(importedBook\)/);

  // P2.10
  assert.match(aiSrc, /looksLikeAnthropicKey/);
  assert.match(aiSrc, /fetchWithTimeout/);
  assert.match(aiSrc, /character\.exampleDialogue/);
  assert.match(aiSrc, /persona\.roleInstructions/);
  assert.match(aiSrc, /loreBeforeHistoryTokens/);
  assert.match(aiSrc, /config\.streaming !== false/);

  // P2.11
  assert.ok(!chatsSrc.includes("'prov_gemini'\n"));
  assert.match(chatsSrc, /getActiveProvider/);
  assert.match(chatsSrc, /confirmAction/);
  assert.match(chatsSrc, /personasById/);
  assert.match(chatsSrc, /prevExpandedRef/);
  assert.match(chatsSrc, /sfxOnly|sfwOnly:\s*true/);
  assert.match(studioSrc, /deleteCharacter\(id\)/);
  assert.match(storySrc, /insets\.top \+ 8/);
  assert.match(bentoSrc, /stopPropagation/);
  assert.match(bentoSrc, /Math\.max\(0,/);
});
