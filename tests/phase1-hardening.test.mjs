import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { extractThoughtAndContent } from '../src/utils/thoughtParser.ts';
import { readOpenAiStream } from '../src/services/openAiStream.ts';
import {
  hydrateProviderSecrets,
  stripAndPersistProviderSecrets,
} from '../src/services/secureKeyStore.ts';
import {
  CURRENT_SCHEMA_VERSION,
  SqliteConversationRepository,
  initializeSqliteSchema,
} from '../src/services/sqliteDatabase.ts';
import { validateProxyTargetUrl } from '../server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function encode(str) {
  return new TextEncoder().encode(str);
}

function createNodeSqliteExecutorWithTx() {
  const raw = new DatabaseSync(':memory:');
  const exec = {
    async execAsync(sql) {
      raw.exec(sql);
    },
    async runAsync(sql, params = []) {
      const res = raw.prepare(sql).run(...params);
      return { changes: Number(res.changes || 0), lastInsertRowId: Number(res.lastInsertRowid || 0) };
    },
    async getAllAsync(sql, params = []) {
      return raw.prepare(sql).all(...params);
    },
    async getFirstAsync(sql, params = []) {
      return raw.prepare(sql).get(...params) ?? null;
    },
  };
  return {
    raw,
    ...exec,
    async withExclusiveTransactionAsync(task) {
      raw.exec('BEGIN IMMEDIATE');
      try {
        await task(exec);
        raw.exec('COMMIT');
      } catch (err) {
        raw.exec('ROLLBACK');
        throw err;
      }
    },
  };
}

test('P1.2: extractThoughtAndContent strips multi-chunk and unclosed thinking tags completely', () => {
  const geminiMulti = '<think>Step 1. </think><think>Step 2.</think>Final visible answer.';
  const res1 = extractThoughtAndContent(geminiMulti);
  assert.equal(res1.thought, 'Step 1. Step 2.');
  assert.equal(res1.content, 'Final visible answer.');

  const separatedAndUnclosed = '<thought>First block</thought>Hello <reasoning>Aborted tail';
  const res2 = extractThoughtAndContent(separatedAndUnclosed);
  assert.equal(res2.thought, 'First block\n\nAborted tail');
  assert.equal(res2.content, 'Hello');
});

test('P1.12: readOpenAiStream propagates JSON-worded API errors, survives partial SSE JSON, and closes unclosed <think>', async () => {
  // 1. Real provider error whose message contains "JSON" must propagate
  const errStream = new ReadableStream({
    start(controller) {
      controller.enqueue(encode('data: {"error":{"message":"Invalid JSON payload sent"}}\n\n'));
      controller.close();
    },
  });
  await assert.rejects(
    () =>
      readOpenAiStream(
        new Response(errStream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
        new AbortController().signal,
        { onDelta: () => {} }
      ),
    /Invalid JSON payload sent/
  );

  // 2. Partial/corrupt SSE frame must be skipped, and unclosed reasoning emits </think> to onDelta
  const partialAndReasoning = new ReadableStream({
    start(controller) {
      controller.enqueue(encode('data: {"choices":[{"delta":\n\n'));
      controller.enqueue(encode('data: {"choices":[{"delta":{"reasoning_content":"pondering"}}]}\n\n'));
      controller.enqueue(encode('data: [DONE]\n\n'));
      controller.close();
    },
  });
  const deltas = [];
  const res2 = await readOpenAiStream(
    new Response(partialAndReasoning, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
    new AbortController().signal,
    { onDelta: c => deltas.push(c) }
  );
  assert.equal(res2.fullText, '<think>pondering</think>');
  assert.deepEqual(deltas, ['<think>pondering', '</think>']);

  // 3. Buffered JSON preserves reasoning_content
  const bufferedRes = new Response(
    JSON.stringify({ choices: [{ message: { reasoning_content: 'hidden', content: 'shown' } }] }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
  const res3 = await readOpenAiStream(bufferedRes, new AbortController().signal, { onDelta: () => {} });
  assert.equal(res3.fullText, '<think>hidden</think>shown');
});

test('P1.3: stripAndPersistProviderSecrets deletes cleared keys when deleteEmptySecrets is true', async () => {
  const store = new Map();
  const driver = {
    async isAvailable() { return true; },
    async getItemAsync(k) { return store.has(k) ? store.get(k) : null; },
    async setItemAsync(k, v) { store.set(k, v); },
    async deleteItemAsync(k) { store.delete(k); },
  };

  const { sanitized } = await stripAndPersistProviderSecrets(
    [{ id: 'prov_gemini', apiKey: 'AIzaSecretKey999', model: 'gemini-2.5-flash' }],
    driver
  );
  assert.equal(sanitized[0].apiKey, '');
  assert.equal((await hydrateProviderSecrets(sanitized, driver))[0].apiKey, 'AIzaSecretKey999');

  // Re-reading sanitized list without deleteEmptySecrets must NOT delete migrated secret
  await stripAndPersistProviderSecrets(sanitized, driver);
  assert.equal((await hydrateProviderSecrets(sanitized, driver))[0].apiKey, 'AIzaSecretKey999');

  // Explicit save with cleared apiKey and deleteEmptySecrets: true removes secret
  await stripAndPersistProviderSecrets(
    [{ id: 'prov_gemini', apiKey: '', model: 'gemini-2.5-flash' }],
    driver,
    'active_provider',
    { deleteEmptySecrets: true }
  );
  assert.equal((await hydrateProviderSecrets(sanitized, driver))[0].apiKey, '');
});

test('P1.6: SQLite v4 persists all ChatMessage fields, uses tx handles cleanly, and handles corrupt JSON', async () => {
  const exec = createNodeSqliteExecutorWithTx();
  const { fts5Supported } = await initializeSqliteSchema(exec);
  assert.equal(CURRENT_SCHEMA_VERSION, 4);
  const repo = new SqliteConversationRepository(exec, fts5Supported);

  await repo.upsertConversation({
    id: 'conv_p1',
    userId: 'user_local_01',
    characterId: 'char_p1',
    personaId: 'pers_1',
    providerId: 'prov_gemini',
    title: 'Test Session',
    messages: [
      {
        id: 'm_full',
        conversationId: 'conv_p1',
        characterId: 'char_p1',
        role: 'assistant',
        senderId: 'char_p1',
        personaId: 'pers_1',
        personaName: 'Ren',
        content: '⚠️ Error: Timeout',
        thought: 'Wait',
        backendPrompt: 'SYSTEM PROMPT DATA',
        finishReason: 'ERROR',
        rawTemplate: '{{char}}: ...',
        isError: true,
        timestamp: 123456,
      },
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  });

  const loaded = await repo.getConversation('conv_p1');
  assert.ok(loaded);
  const msg = loaded.messages[0];
  assert.equal(msg.backendPrompt, 'SYSTEM PROMPT DATA');
  assert.equal(msg.finishReason, 'ERROR');
  assert.equal(msg.senderId, 'char_p1');
  assert.equal(msg.personaId, 'pers_1');
  assert.equal(msg.personaName, 'Ren');
  assert.equal(msg.rawTemplate, '{{char}}: ...');
  assert.equal(msg.isError, true);

  // Corrupt JSON row must not crash getConversation
  await exec.runAsync("UPDATE messages SET swipes_json = '{bad_json' WHERE id = 'm_full'");
  const loadedCorrupt = await repo.getConversation('conv_p1');
  assert.ok(loadedCorrupt);
  assert.equal(loadedCorrupt.messages[0].swipes, undefined);
});

test('P1.10: validateProxyTargetUrl blocks SSRF targets by default and always blocks metadata endpoints', () => {
  assert.equal(validateProxyTargetUrl('https://openrouter.ai/api/v1/chat/completions').ok, true);
  assert.equal(validateProxyTargetUrl('http://169.254.169.254/latest/meta-data').ok, false);
  assert.equal(validateProxyTargetUrl('http://169.254.169.254/latest/meta-data', true).ok, false);
  assert.equal(validateProxyTargetUrl('http://127.0.0.1:8080/v1', false).ok, false);
  assert.equal(validateProxyTargetUrl('http://192.168.1.25:1234/v1', false).ok, false);
  assert.equal(validateProxyTargetUrl('http://127.0.0.1:8080/v1', true).ok, true);
  assert.equal(validateProxyTargetUrl('file:///etc/passwd', true).ok, false);
});

test('P1 source regressions: App start-chat, native alerts, SplashScreen, and provider key reset', async () => {
  const [appSrc, settingsSrc, studioSrc, creatorSrc, splashSrc] = await Promise.all([
    fs.readFile(path.join(ROOT, 'App.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/SettingsScreen.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/UserStudioScreen.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/CharacterCreatorScreen.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/components/SplashScreen.tsx'), 'utf8'),
  ]);

  assert.ok(appSrc.includes('...(existingSaved || {})'));
  assert.ok(appSrc.includes('character.contentRating ??'));
  assert.doesNotMatch(settingsSrc, /setApiKey\(found\.apiKey \|\| apiKey/);
  assert.doesNotMatch(settingsSrc, /(?<![.\w])(?:alert|confirm)\(/);
  assert.doesNotMatch(studioSrc, /(?<![.\w])(?:alert|confirm)\(/);
  assert.doesNotMatch(creatorSrc, /(?<![.\w])(?:alert|confirm)\(/);
  assert.ok(studioSrc.includes('lbEntryKeyDrafts'));
  assert.doesNotMatch(splashSrc, /shadowOpacity:\s*glowAnim/);
});
