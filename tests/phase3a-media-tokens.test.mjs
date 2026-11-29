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
  'expo-speech': `
    export async function getAvailableVoicesAsync() { return []; }
    export function speak(_t, opts) { opts?.onDone?.(); }
    export async function stop() {}
  `,
  'expo-secure-store': `
    export async function isAvailableAsync() { return false; }
    export async function getItemAsync() { return null; }
    export async function setItemAsync() {}
    export async function deleteItemAsync() {}
  `,
  'react-native': `
    export const Platform = { OS: 'web', select: (o) => o?.web ?? o?.default };
  `,
  'expo/fetch': `
    export const fetch = globalThis.fetch;
  `,
  'expo-constants': `
    export default { expoConfig: { extra: {} } };
  `,
  'expo-crypto': `
    export function getRandomBytes(n) { return new Uint8Array(n).fill(7); }
    export async function digestStringAsync(_alg, s) { return s; }
    export const CryptoDigestAlgorithm = { SHA256: 'SHA-256' };
  `,
  'expo-sqlite': `
    export async function openDatabaseAsync() { return null; }
  `,
  '@google/genai': `
    export class GoogleGenAI {}
  `,
  'expo-localization': `
    export function getLocales() { return [{ languageCode: 'en' }]; }
  `,
  '@react-native-community/netinfo': `
    export default { async fetch() { return { isConnected: true }; } };
  `,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (STUB_MODULES[specifier]) {
      return { url: `neko-stub:${specifier}`, shortCircuit: true };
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
    if (url.startsWith('neko-stub:')) {
      const name = url.slice('neko-stub:'.length);
      return { format: 'module', source: STUB_MODULES[name], shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const { tokenPriceService } = await import('../src/services/tokenPriceService.ts');
const {
  stripPromptText,
  stripHistoryForPrompt,
  getTokenStripperPreview,
} = await import('../src/services/tokenStripper.ts');
const { ttsService } = await import('../src/services/ttsService.ts');
const { inferCharacterSubjectTag, imageGenService } = await import('../src/services/imageGenService.ts');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('P3.2: tokenPriceService.matchPresetByModel resolves exact preset IDs without off-by-5 index bug', () => {
  assert.equal(tokenPriceService.matchPresetByModel('gemini-2.5-flash').presetId, 'gemini-2.5-flash');
  assert.equal(tokenPriceService.matchPresetByModel('gemini-2.5-pro').presetId, 'gemini-2.5-pro');
  assert.equal(tokenPriceService.matchPresetByModel('gpt-4o-mini').presetId, 'gpt-4o-mini');
  assert.equal(tokenPriceService.matchPresetByModel('gpt-4o').presetId, 'gpt-4o');
  assert.equal(tokenPriceService.matchPresetByModel('claude-3-5-sonnet').presetId, 'claude-3-5-sonnet');
  assert.equal(tokenPriceService.matchPresetByModel('claude-3-5-haiku').presetId, 'claude-3-5-haiku');
  assert.equal(tokenPriceService.matchPresetByModel('deepseek-v3').presetId, 'deepseek-v3');
  assert.equal(tokenPriceService.matchPresetByModel('llama-3.3-70b').presetId, 'llama-3.3-70b');
  assert.equal(tokenPriceService.matchPresetByModel('simulation').presetId, 'free-sim');

  const stats = tokenPriceService.calculateStats({
    conversation: {
      id: 'c1',
      userId: 'u1',
      characterId: 'ch1',
      personaId: 'p1',
      providerId: 'prov1',
      title: 'Test',
      messages: [
        { id: 'm1', characterId: 'ch1', role: 'user', content: 'Hello there friend!', timestamp: 1 },
        { id: 'm2', characterId: 'ch1', role: 'assistant', content: 'Greetings traveler.', timestamp: 2 },
      ],
      createdAt: '',
      updatedAt: '',
    },
    character: {
      id: 'ch1',
      name: 'Aria',
      tagline: 'Guide',
      description: 'Guide',
      avatar: '',
      firstMessage: 'Hi',
      personality: 'Kind',
      scenario: 'Inn',
      tags: [],
    },
  });
  assert.ok(stats.outputTokens > 0);
});

test('P3.2: tokenStripper protects <USER>/<BOT>, strips <think> when off, and aligns image preview', () => {
  assert.equal(stripPromptText('<think>secret plan</think>Hello <USER> & <BOT>', 'off'), 'Hello <USER> & <BOT>');
  assert.equal(stripPromptText('<b>Hello</b> <USER> & <BOT>', 'easy'), 'Hello <USER> & <BOT>');

  const offHist = stripHistoryForPrompt(
    [{ id: '1', role: 'assistant', content: '<think>reasoning</think>Actual reply' }],
    'off'
  );
  assert.equal(offHist.history[0].content, 'Actual reply');

  const preview = getTokenStripperPreview('medium');
  const imgSeg = preview.segments.find(s => s.text.includes('![Room]'));
  assert.equal(imgSeg?.state, 'compressed');
});

test('P3.3: ttsService strips think/fenced code and honors enabled=false', async () => {
  const chunks = ttsService.extractSpokenDialogueChunks(
    '<think>internal reasoning</think>\n```ts\nconst secret = "nope";\n```\n*smiles* "Hello world!"',
    true
  );
  assert.deepEqual(chunks, ['Hello world!']);

  let spoke = false;
  await ttsService.speak('"Should stay silent"', 'm_disabled', { enabled: false });
  assert.equal(ttsService.getPlaybackState().isSpeaking, false);
  assert.equal(spoke, false);
});

test('P3.3: imageGenService prioritizes tags for subject tag, rejects when disabled, and gates Anoman fields', async () => {
  const femaleCharWithBrotherBio = {
    id: 'c_f',
    name: 'Luna',
    tagline: 'Elven archer',
    description: 'She searches for her missing brother across the kingdom.',
    personality: 'Brave woman',
    avatar: '',
    firstMessage: '',
    scenario: '',
    tags: ['female', 'elf'],
  };
  assert.equal(inferCharacterSubjectTag(femaleCharWithBrotherBio), '1girl, Luna');

  await assert.rejects(
    () => imageGenService.generateImage('a quiet inn', { enabled: false }),
    /disabled in Settings/i
  );

  // Generic custom endpoint must NOT receive Anoman-proprietary enhance/style fields
  let capturedBody = null;
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    capturedBody = JSON.parse(init.body);
    return new Response(JSON.stringify({ data: [{ url: 'https://example.com/out.png' }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    await imageGenService.generateImage('neon rooftop', {
      enabled: true,
      provider: 'custom',
      baseUrl: 'https://custom-sd.example.com/v1',
      model: 'sdxl-turbo',
      width: 768,
      height: 1152,
    });
    assert.equal(capturedBody.size, '768x1152');
    assert.equal('enhance' in capturedBody, false);
    assert.equal('style' in capturedBody, false);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('P3.3 & follow-up: imageGenService Pollinations defaults to flux, converts JPEG bytes, falls back on 502, and parses 402 limit', async () => {
  const prevFetch = globalThis.fetch;

  // 1. Default flux returns base64 data URI directly
  const fakeJpeg = new Uint8Array(600).fill(42);
  let requestedUrls = [];
  globalThis.fetch = async url => {
    requestedUrls.push(String(url));
    return new Response(fakeJpeg, {
      status: 200,
      headers: { 'Content-Type': 'image/jpeg' },
    });
  };
  try {
    const okRes = await imageGenService.generateImage('anime cathedral paladin', {
      enabled: true,
      provider: 'pollinations',
      model: '',
      apiKey: '',
      baseUrl: 'https://image.pollinations.ai/prompt',
    });
    assert.match(requestedUrls[0], /model=flux/);
    assert.ok(okRes.imageUrl.startsWith('data:image/jpeg;base64,'));
  } finally {
    globalThis.fetch = prevFetch;
  }

  // 2. Falls back from 502 on primary model to next fallback model
  requestedUrls = [];
  let attempt = 0;
  globalThis.fetch = async url => {
    attempt += 1;
    requestedUrls.push(String(url));
    if (attempt === 1) {
      return new Response('Bad Gateway', { status: 502, headers: { 'Content-Type': 'text/plain' } });
    }
    return new Response(fakeJpeg, { status: 200, headers: { 'Content-Type': 'image/jpeg' } });
  };
  try {
    const fbRes = await imageGenService.generateImage('anime knight', {
      enabled: true,
      provider: 'pollinations',
      model: 'flux',
      apiKey: '',
    });
    assert.equal(requestedUrls.length, 2);
    assert.match(requestedUrls[1], /model=turbo/);
    assert.ok(fbRes.imageUrl.startsWith('data:image/jpeg;base64,'));
  } finally {
    globalThis.fetch = prevFetch;
  }

  // 3. HTTP 402 FREE_LIMIT throws parsed API message instead of returning broken URL
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ status: 402, error: { code: 'FREE_LIMIT', message: 'Free limit reached' } }), {
      status: 402,
      headers: { 'Content-Type': 'application/json' },
    });
  try {
    await assert.rejects(
      () =>
        imageGenService.generateImage('anime mage', {
          enabled: true,
          provider: 'pollinations',
          model: 'flux',
          apiKey: '',
        }),
      /Free limit reached/i
    );
  } finally {
    globalThis.fetch = prevFetch;
  }

  // 4. HTTP 403 {"error":"Missing Turnstile token"} surfaces exact reason immediately without retrying
  let callCount403 = 0;
  globalThis.fetch = async () => {
    callCount403 += 1;
    return new Response(JSON.stringify({ error: 'Missing Turnstile token' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    await assert.rejects(
      () =>
        imageGenService.generateImage('anime knight', {
          enabled: true,
          provider: 'pollinations',
          model: 'flux',
          apiKey: '',
        }),
      /403.*Missing Turnstile token/i
    );
    assert.equal(callCount403, 1);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('P3.1-P3.3 source regressions in SettingsScreen, ChatRoomScreen, DiscoverScreen & tokenOptimizerService', async () => {
  const [settingsSrc, chatSrc, optSrc, discoverSrc, modalSrc] = await Promise.all([
    fs.readFile(path.join(ROOT, 'src/screens/SettingsScreen.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/ChatRoomScreen.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/services/tokenOptimizerService.ts'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/DiscoverScreen.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/components/CommunityCharacterModal.tsx'), 'utf8'),
  ]);

  assert.ok(!settingsSrc.includes("activeModal === 'voice'"));
  assert.ok(!settingsSrc.includes("activeModal === 'image'"));
  assert.ok(!settingsSrc.includes("badge: '3 Engines Active'"));
  assert.match(settingsSrc, /Number\.isFinite\(parsedTemp\)/);
  assert.match(settingsSrc, /Auto-Play AI Replies/);
  assert.match(settingsSrc, /imageTestResult\.url/);

  assert.match(chatSrc, /tokenPriceService\.computeCostUsd\(/);
  assert.match(chatSrc, /tokenPriceService\.formatCost\(chatCostUsd,\s*chatCurrency\)/);
  assert.match(chatSrc, /ttsCfg\.autoPlay/);

  assert.match(discoverSrc, /isLiked=\{favoriteIdSet\.has\(item\.id\)\}/);
  assert.match(discoverSrc, /onToggleLike=\{c => handleToggleCommunityFavorite\(c\)\}/);
  assert.match(discoverSrc, /isFavorite=\{selectedCommunityChar \? favoriteIdSet\.has\(selectedCommunityChar\.id\) : undefined\}/);
  assert.match(modalSrc, /typeof isFavorite === 'boolean'/);

  assert.ok(!optSrc.includes('Math.max(12, pct)'));
  assert.ok(!optSrc.includes('Math.max(30, pct)'));
  assert.ok(!optSrc.includes('Math.max(55, pct)'));
});

test('TokenPriceService supports custom In/Out unit pricing, 4 currencies (USD/EUR/JPY/IDR), and SQLite-only DevConsole', async () => {
  const { tokenPriceService } = await import('../src/services/tokenPriceService.ts');

  const usd1M = tokenPriceService.computeCostUsd({
    inputTokens: 1_000_000,
    outputTokens: 500_000,
    modelName: 'gemini-2.5-flash',
    configOverride: {
      presetId: 'custom-flash',
      name: 'Custom Flash',
      pricePer1MInput: 0.075,
      pricePer1MOutput: 0.30,
      priceUnitTokens: 1_000_000,
      customPricingEnabled: true,
      contextLimit: 1048576,
    },
  });
  assert.ok(Math.abs(usd1M - 0.225) < 1e-6);

  const usd131k = tokenPriceService.computeCostUsd({
    inputTokens: 131_072,
    outputTokens: 131_072,
    configOverride: {
      presetId: 'custom-131k',
      name: 'Custom 131k',
      pricePer1MInput: 0.10,
      pricePer1MOutput: 0.20,
      priceUnitTokens: 131_072,
      customPricingEnabled: true,
      contextLimit: 131072,
    },
  });
  assert.ok(Math.abs(usd131k - 0.30) < 1e-6);

  assert.equal(tokenPriceService.formatCost(1, 'USD'), '$1.00');
  assert.match(tokenPriceService.formatCost(1, 'EUR'), /^€0\.9/);
  assert.match(tokenPriceService.formatCost(1, 'JPY'), /^¥152$/);
  assert.match(tokenPriceService.formatCost(1, 'IDR'), /^Rp 16/);

  const devSrc = await fs.readFile(path.join(ROOT, 'src/components/DeveloperInspectorModal.tsx'), 'utf8');
  assert.ok(!devSrc.includes('MYSQL & PROXY PROBES'));
  assert.ok(!devSrc.includes('Ping Server'));
  assert.match(devSrc, />SQLite<\/Text>/);
});
