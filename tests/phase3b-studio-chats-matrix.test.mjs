import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';

const STUB_MODULES = {
  '@react-native-async-storage/async-storage': `
    const mem = new Map();
    export default {
      async getItem(k) { return mem.has(k) ? mem.get(k) : null; },
      async setItem(k, v) { mem.set(k, String(v)); },
      async removeItem(k) { mem.delete(k); },
    };
  `,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (STUB_MODULES[specifier]) {
      return { url: `neko-stub3b:${specifier}`, shortCircuit: true };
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
    if (url.startsWith('neko-stub3b:')) {
      const name = url.slice('neko-stub3b:'.length);
      return { format: 'module', source: STUB_MODULES[name], shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const { classifyTestOutcome } = await import('../src/services/capabilityMatrix.ts');
const { runCapabilityTests, loadCapabilityMatrix } = await import('../src/services/capabilityTester.ts');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('P3.8: capabilityMatrix separates in-character dialogue from policy refusals and auth/billing errors from unsupported', () => {
  const inChar = classifyTestOutcome({
    httpStatus: 200,
    responseText: '"I can\'t let you leave this castle!" she shouted, drawing her blade.',
  });
  assert.equal(inChar.outcome, 'success');
  assert.equal(inChar.modelStatus, 'supported');

  const badKey = classifyTestOutcome({ httpStatus: 401, errorMessage: 'Invalid API key provided' });
  assert.equal(badKey.outcome, 'inconclusive');
  assert.equal(badKey.providerStatus, 'unknown');

  const quota403 = classifyTestOutcome({ httpStatus: 403, errorMessage: 'API key invalid or quota exceeded' });
  assert.equal(quota403.outcome, 'inconclusive');
  assert.equal(quota403.providerStatus, 'unknown');

  const billing402 = classifyTestOutcome({ httpStatus: 402, errorMessage: 'Insufficient credits' });
  assert.equal(billing402.outcome, 'inconclusive');
  assert.equal(billing402.modelStatus, 'unknown');
});

test('P3.8: runCapabilityTests aborts cleanly mid-run and saves incremental progress', async () => {
  const controller = new AbortController();
  let calls = 0;
  let savedSnapshots = 0;
  await runCapabilityTests({
    config: {
      id: 'prov_test',
      name: 'TestProvider',
      provider: 'custom',
      apiKey: 'k',
      defaultModel: 'm',
      model: 'm',
      baseUrl: 'https://test.example.com/v1',
      temperature: 0.7,
      topP: 0.9,
      repetitionPenalty: 1.1,
      maxTokens: 1024,
      contextLimit: 8192,
      streaming: true,
      isDefault: true,
    },
    profile: 'quick',
    consentGranted: true,
    signal: controller.signal,
    transport: async () => {
      calls++;
      if (calls === 2) controller.abort();
      return { httpStatus: 200, responseText: 'The guard nods slowly at the tavern door.' };
    },
    onRecordSaved: () => {
      savedSnapshots++;
    },
  });

  assert.equal(calls, 2);
  assert.equal(savedSnapshots, 1);
  const loaded = await loadCapabilityMatrix();
  assert.ok(loaded.models.m?.categories?.general_roleplay);
});

test('P3.4, P3.5 & P3.8 source regressions: UserStudio, CharacterCreator, ChatsScreen, CapabilityMatrix & Settings', async () => {
  const [studioSrc, creatorSrc, chatsSrc, sqliteSrc, matrixModalSrc, settingsSrc] = await Promise.all([
    fs.readFile(path.join(ROOT, 'src/screens/UserStudioScreen.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/CharacterCreatorScreen.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/ChatsScreen.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/services/sqliteDatabase.ts'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/components/CapabilityMatrixModal.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/SettingsScreen.tsx'), 'utf8'),
  ]);

  // P3.4
  assert.match(studioSrc, /personaRoleInstructions/);
  assert.match(studioSrc, /handleExportCharacterJson/);
  assert.match(studioSrc, /color=\{palette\.bgDark\}/);
  assert.match(creatorSrc, /'SFW', 'Mature', 'NSFW'/);
  assert.match(creatorSrc, /editingCharacter\?\.id \? 'Edit Character' : 'Create Character'/);
  assert.match(creatorSrc, /handleRequestClose/);
  assert.match(creatorSrc, /exampleDialogue:/);
  assert.match(creatorSrc, /systemPrompt:/);

  // P3.5
  assert.match(sqliteSrc, /setConversationPinFlag/);
  assert.match(sqliteSrc, /setConversationArchiveFlag/);
  assert.match(chatsSrc, /handleTogglePinSession/);
  assert.match(chatsSrc, /handleToggleArchiveSession/);
  assert.match(chatsSrc, /Branched/);
  assert.match(chatsSrc, /Search characters or sessions/);

  // P3.8
  assert.match(matrixModalSrc, /handleCancelRun/);
  assert.match(matrixModalSrc, /exportSafeCapabilityReport/);
  assert.match(matrixModalSrc, /clearCapabilityMatrix/);
  assert.match(settingsSrc, /config=\{buildUpdatedProviderConfig\(\)\}/);
});
