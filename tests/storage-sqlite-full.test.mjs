import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const withAndroidAsyncStorageSize = require('../plugins/withAndroidAsyncStorageSize.js');

test('withAndroidAsyncStorageSize sets AsyncStorage_db_size_in_MB to 100 and is idempotent', async () => {
  const baseConfig = {
    name: 'NekoChat',
    slug: 'nekochat',
    modResults: [
      { type: 'property', key: 'org.gradle.jvmargs', value: '-Xmx2048m' },
      { type: 'property', key: 'AsyncStorage_db_size_in_MB', value: '6' },
    ],
  };

  // Run the config plugin twice to verify idempotency and replacement of older values.
  const firstPass = withAndroidAsyncStorageSize({ ...baseConfig }, 100);
  const mod1 = await firstPass.mods.android.gradleProperties({
    modRequest: {},
    modResults: [...baseConfig.modResults],
  });
  const mod2 = await withAndroidAsyncStorageSize({ ...baseConfig }, 100).mods.android.gradleProperties({
    modRequest: {},
    modResults: [...mod1.modResults],
  });

  const entries = mod2.modResults.filter(
    item => item.type === 'property' && item.key === 'AsyncStorage_db_size_in_MB'
  );
  assert.equal(entries.length, 1);
  assert.equal(entries[0].value, '100');
  assert.equal(
    mod2.modResults.some(item => item.key === 'org.gradle.jvmargs' && item.value === '-Xmx2048m'),
    true
  );
});

test('storageService.isQuotaExceededError handles Android SQLITE_FULL code 13', () => {
  const source = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/storageService.ts'),
    'utf8'
  );
  const match = source.match(/return (\/[^;]+\/i)\.test\(/);
  assert.ok(match, 'Expected regex check in isQuotaExceededError');

  const regexLiteral = match[1];
  const lastSlash = regexLiteral.lastIndexOf('/');
  const pattern = new RegExp(regexLiteral.slice(1, lastSlash), regexLiteral.slice(lastSlash + 1));

  assert.equal(pattern.test('database or disk is full (code 13 SQLITE_FULL[13])'), true);
  assert.equal(pattern.test('QuotaExceededError: storage full'), true);
  assert.equal(pattern.test('network timeout'), false);
});

test('localMediaStorage defines compact/balanced/high presets and formatBytes helper', () => {
  const source = fs.readFileSync(
    path.resolve(process.cwd(), 'src/utils/localMediaStorage.ts'),
    'utf8'
  );
  assert.match(source, /compact:\s*\{\s*avatarMaxDim:\s*512,\s*wallpaperMaxDim:\s*1080,\s*compress:\s*0\.72/);
  assert.match(source, /balanced:\s*\{\s*avatarMaxDim:\s*720,\s*wallpaperMaxDim:\s*1440,\s*compress:\s*0\.82/);
  assert.match(source, /high:\s*\{\s*avatarMaxDim:\s*1080,\s*wallpaperMaxDim:\s*1920,\s*compress:\s*0\.9/);
  assert.match(source, /export function formatBytes\(/);
  assert.match(source, /export async function cleanupUnusedLocalMedia\(/);
});
