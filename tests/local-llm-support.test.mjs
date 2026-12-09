import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CONSERVATIVE_DEFAULT_CONTEXT_LIMIT,
  LOCAL_DEFAULT_CONTEXT_LIMIT,
  isLocalEndpointUrl,
  resolveContextBudget,
} from '../src/services/promptBudget.ts';

test('isLocalEndpointUrl identifies LAN, localhost, and .local endpoints accurately', () => {
  assert.equal(isLocalEndpointUrl('http://127.0.0.1:8080/v1'), true);
  assert.equal(isLocalEndpointUrl('http://localhost:11434/v1'), true);
  assert.equal(isLocalEndpointUrl('http://192.168.1.42:11434/v1'), true);
  assert.equal(isLocalEndpointUrl('http://10.0.0.15:1234/v1'), true);
  assert.equal(isLocalEndpointUrl('http://172.16.5.2:5001/v1'), true);
  assert.equal(isLocalEndpointUrl('http://mypc.local:11434/v1'), true);

  assert.equal(isLocalEndpointUrl('https://api.openai.com/v1'), false);
  assert.equal(isLocalEndpointUrl('https://openrouter.ai/api/v1'), false);
  assert.equal(isLocalEndpointUrl('http://172.32.0.1:8000/v1'), false);
  assert.equal(isLocalEndpointUrl(''), false);
});

test('resolveContextBudget keeps 16384 conservative fallback unless local user/model override is set', () => {
  const localDefault = resolveContextBudget({
    provider: 'custom',
    baseUrl: 'http://192.168.1.50:11434/v1',
    model: 'llama3.1:8b',
  });
  assert.equal(localDefault.contextLimit, CONSERVATIVE_DEFAULT_CONTEXT_LIMIT);
  assert.equal(localDefault.contextSource, 'heuristic_fallback');

  const localOverride = resolveContextBudget({
    provider: 'custom',
    baseUrl: 'http://127.0.0.1:8080/v1',
    model: 'qwen2.5:3b',
    userConfiguredContextLimit: true,
    contextLimit: LOCAL_DEFAULT_CONTEXT_LIMIT,
  });
  assert.equal(localOverride.contextLimit, 8192);
  assert.equal(localOverride.contextSource, 'user_provider');
});

test('app.json enables usesCleartextTraffic for Android LAN/localhost HTTP LLM servers', () => {
  const appJson = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'app.json'), 'utf8')
  );
  const buildProps = appJson.expo.plugins.find(
    (p) => Array.isArray(p) && p[0] === 'expo-build-properties'
  );
  assert.ok(buildProps);
  assert.equal(buildProps[1].android.usesCleartextTraffic, true);
});
