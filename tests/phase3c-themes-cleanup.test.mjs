import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';

const STUB_MODULES = {
  'react-native': `
    export const Platform = { OS: 'web', select: (o) => o?.web ?? o?.default };
    export const Animated = { Value: class {}, timing: () => ({ start: () => {} }), spring: () => ({ start: () => {} }) };
    export const Easing = {
      bezier: () => (t) => t,
      linear: (t) => t,
      out: (fn) => fn,
      cubic: (t) => t,
      quad: (t) => t,
      exp: (t) => t,
      back: () => (t) => t,
    };
  `,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (STUB_MODULES[specifier]) {
      return { url: `neko-stub3c:${specifier}`, shortCircuit: true };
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
    if (url.startsWith('neko-stub3c:')) {
      const name = url.slice('neko-stub3c:'.length);
      return { format: 'module', source: STUB_MODULES[name], shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const { normalizeImportantCssRule, parseCssColorAlpha, boostColorOpacity } = await import('../src/theme/colors.ts');
const { validateThemePack } = await import('../src/theme/themePackSchema.ts');
const {
  UI_SKINS,
  getScreenBg,
  getSurfaceBg,
  getCardSurfaceStyle,
  resolvePaletteWithPack,
  resolveSkinWithPack,
} = await import('../src/theme/themes/index.ts');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('P3.6: normalizeImportantCssRule avoids duplicate !important sequences', () => {
  const normalized = normalizeImportantCssRule('.css-1 { color: #00F0FF; background-color: #000 !important; }');
  assert.ok(!normalized.includes('!important; !important;'));
  assert.ok(!normalized.includes('!important !important'));
  assert.match(normalized, /color:\s*#00F0FF\s+!important/);
});

test('P3.6: material and bento baseSkins respect pack screenBg/surfaceBg and cardBorderAccentMix', () => {
  const nordPack = validateThemePack({
    schemaVersion: 1,
    id: 'nord-test',
    name: 'Nord Test',
    baseSkin: 'material',
    surfaces: {
      screenBg: '#191E26',
      surfaceBg: '#232934',
      surfaceSubtleBg: '#2E3440',
    },
    palette: {
      accent: '#88C0D0',
      bgDark: '#191E26',
      bgSurface: '#232934',
      bgSurfaceSubtle: '#2E3440',
      dockBg: 'rgba(25, 30, 38, 0.9)',
    },
  });
  assert.ok(nordPack);
  const pal = resolvePaletteWithPack('nord-test', nordPack);
  const nordSkin = resolveSkinWithPack('material', nordPack, pal.id);
  assert.equal(getScreenBg(pal, nordSkin), '#191E26');
  assert.equal(getSurfaceBg(pal, nordSkin), '#232934');

  const cardStyle = getCardSurfaceStyle(pal, {
    ...UI_SKINS.bento,
    cardBorderAccentMix: 0.25,
  });
  assert.equal(cardStyle.borderColor, `rgba(${pal.accentRgb}, 0.25)`);
});

test('P3.7: validateThemePack derives accentRgb from rgba(10, 20, 30, 1.0) and rejects out-of-range RGB', () => {
  const rgbaPack = validateThemePack({
    schemaVersion: 1,
    id: 'rgba-test',
    name: 'RGBA Pack',
    baseSkin: 'bento',
    supportsBuiltInPalettes: false,
    palette: {
      accent: 'rgba(10, 20, 30, 1.0)',
      bgDark: '#0c0e14',
      bgSurface: '#12151e',
      bgSurfaceSubtle: '#1a1e2a',
      dockBg: 'rgba(12, 14, 20, 0.9)',
    },
  });
  assert.ok(rgbaPack);
  assert.equal(rgbaPack.palette?.accentRgb, '10, 20, 30');

  // supportsBuiltInPalettes: false restricts resolution to pack palettes
  const resolved = resolvePaletteWithPack('midnight', rgbaPack);
  assert.equal(resolved.id, 'rgba-test');

  const outOfRange = validateThemePack({
    schemaVersion: 1,
    id: 'bad-rgb',
    name: 'Bad RGB',
    baseSkin: 'bento',
    palette: {
      accent: 'rgb(300, 0, 0)',
      bgDark: '#000',
      bgSurface: '#111',
      bgSurfaceSubtle: '#222',
      dockBg: 'rgba(0,0,0,0.8)',
    },
  });
  assert.equal(outOfRange, null);
});

test('P3.6, P3.7 & P3.9 source regressions: App, ThemeContext, ThemeStoreModal, SmoothTransition & pruned dead code', async () => {
  const [appSrc, ctxSrc, storeModalSrc, settingsSrc, aiSrc, discoverSrc, transitionSrc, typesSrc, sheetSrc, dockSrc, cardSrc] = await Promise.all([
    fs.readFile(path.join(ROOT, 'App.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/theme/ThemeContext.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/components/ThemeStoreModal.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/SettingsScreen.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/services/aiProviderService.ts'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/DiscoverScreen.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/components/SmoothTransition.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/types/index.ts'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/components/BottomSheetModal.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/components/CapsuleDock.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/components/CommunityCharacterCard.tsx'), 'utf8'),
  ]);

  assert.ok(!appSrc.includes('applyThemePalette(settings.theme)'));
  assert.ok(!ctxSrc.includes('const palette = applyThemePalette('));
  assert.ok(!storeModalSrc.includes('`${accent}33`'));
  assert.match(storeModalSrc, /fetchRemotePackPreview/);
  assert.match(storeModalSrc, /installThemePackFromJson/);
  assert.match(storeModalSrc, /expo-document-picker/);
  assert.match(storeModalSrc, /handlePickThemeFile/);
  assert.match(storeModalSrc, /packToManifestItem/);
  assert.match(storeModalSrc, /Update to v/);
  assert.match(storeModalSrc, /Supported Colors \(/);
  assert.match(storeModalSrc, /expandedStorePackId/);
  assert.match(storeModalSrc, /handleInstallOrApplyColorScheme/);
  assert.match(dockSrc, /cornerRadii/);
  assert.match(dockSrc, /split_pills/);
  assert.match(dockSrc, /notched/);
  assert.match(dockSrc, /top_rounded/);
  assert.match(cardSrc, /skin\.cardLayout/);
  assert.match(cardSrc, /'poster'/);
  assert.match(cardSrc, /'compact'/);
  assert.match(settingsSrc, /onApplyColorScheme=\{handleApplyStoreColorScheme\}/);
  assert.match(settingsSrc, /activeThemeId=\{settings\?\.theme\}/);
  assert.match(transitionSrc, /enterTranslateY/);
  assert.match(transitionSrc, /enterScaleFrom/);
  assert.match(sheetSrc, /isTranslucentSheet = parseCssColorAlpha\(effectiveBgCandidate\) < 0\.95/);
  assert.match(sheetSrc, /shouldFrostBlur = skin\.id === 'ios' \|\| isTranslucentSheet/);

  assert.ok(!aiSrc.includes('testNsfwCapability'));
  assert.ok(!discoverSrc.includes('scopeDropdownOpen'));
  assert.ok(!typesSrc.includes('customProxyUrl'));
  assert.ok(!typesSrc.includes('showTokenCounter'));
  assert.ok(!typesSrc.includes('activePersonaId'));
  await assert.rejects(() => fs.access(path.join(ROOT, 'src/components/PersonaPill.tsx')));
});

test('BottomSheet translucent background detection & Android opacity boost helpers', () => {
  assert.equal(parseCssColorAlpha('rgba(33, 34, 48, 0.76)'), 0.76);
  assert.equal(parseCssColorAlpha('#12151e'), 1);
  assert.ok(Math.abs(parseCssColorAlpha('#12151ecc') - 204 / 255) < 0.001);
  assert.equal(boostColorOpacity('rgba(33, 34, 48, 0.76)', 0.92), 'rgba(33, 34, 48, 0.92)');
  assert.equal(boostColorOpacity('#12151e', 0.92), '#12151e');
});

test('CI safety: tracked src/ files never import .gitignored local-only modules', async () => {
  async function listTsFiles(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        files.push(...(await listTsFiles(full)));
      } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
        files.push(full);
      }
    }
    return files;
  }

  const srcFiles = await listTsFiles(path.join(ROOT, 'src'));
  const forbiddenPatterns = [
    /from\s+['"][^'"]*mysqlBackendService['"]/,
    /require\(\s*['"][^'"]*mysqlBackendService['"]\s*\)/,
    /from\s+['"][^'"]*(?:\/|\\)(?:server|database)(?:\/|\\)/,
  ];

  for (const file of srcFiles) {
    if (file.endsWith(`${path.sep}mysqlBackendService.ts`)) continue;
    const content = await fs.readFile(file, 'utf8');
    for (const pat of forbiddenPatterns) {
      assert.doesNotMatch(
        content,
        pat,
        `${path.relative(ROOT, file)} must not statically import .gitignored local modules`
      );
    }
  }
});

test('Discover performance & pagination regressions: Chub lightweight avatars, Datacat non-overlapping cursor, and sticky isLoadingMore fix', async () => {
  const [catalogSrc, discoverSrc] = await Promise.all([
    fs.readFile(path.join(ROOT, 'src/services/communityCatalogService.ts'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/DiscoverScreen.tsx'), 'utf8'),
  ]);

  assert.match(catalogSrc, /pickCardAndFallbackAvatar\(/);
  assert.match(catalogSrc, /getChubHeaders\(/);
  assert.match(catalogSrc, /cursor \+= rawList\.length;/);
  assert.match(catalogSrc, /nextOffset: cursor/);
  assert.match(discoverSrc, /datacatOffsetRef/);
  assert.match(discoverSrc, /setIsLoadingMore\(false\)/);
});

test('Smart bug catcher builds GitHub Issues template URL with crash log and no device info', async () => {
  const { buildGitHubBugIssueUrl } = await import('../src/utils/bugReportUrl.ts');
  const url = buildGitHubBugIssueUrl({
    errorName: 'TypeError',
    errorMessage: 'undefined is not a function',
    stack: 'TypeError: undefined is not a function\n    at CreatorProfileModal',
    componentStack: 'in CreatorProfileModal',
    appVersion: '0.2.5',
    platform: 'android',
  });

  assert.ok(url.startsWith('https://github.com/JustBadThinker/nekochat/issues/new?'));
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('labels'), 'bug');
  assert.equal(parsed.searchParams.get('title'), '[Bug]: undefined is not a function');
  const body = parsed.searchParams.get('body') || '';
  assert.match(body, /Version:\*\* v0\.2\.5/);
  assert.match(body, /Platform:\*\* android/);
  assert.match(body, /no device info/);
  assert.match(body, /CreatorProfileModal/);
});

test('v0.2.6 mobile model dropdown & live chat NSFW refusal flag are wired', async () => {
  const [bottomSheetSrc, settingsSrc, chatRoomSrc] = await Promise.all([
    fs.readFile(path.join(ROOT, 'src/components/BottomSheetModal.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/SettingsScreen.tsx'), 'utf8'),
    fs.readFile(path.join(ROOT, 'src/screens/ChatRoomScreen.tsx'), 'utf8'),
  ]);

  assert.match(bottomSheetSrc, /keyboardShouldPersistTaps=\{props\.keyboardShouldPersistTaps \?\? 'handled'\}/);
  assert.doesNotMatch(bottomSheetSrc, /shouldActivateOnStart:\s*true/);
  assert.doesNotMatch(bottomSheetSrc, /disallowInterruption:\s*true/);
  assert.match(settingsSrc, /keyboardShouldPersistTaps="handled"/);
  assert.match(chatRoomSrc, /isModelRefusalText\(/);
  assert.match(chatRoomSrc, /recordManualCapabilityResult\(/);
});

test('v0.2.6+ ThemePack shadow & frame styles (neo_brutal, win95_bevel, mac_classic, neumorphic) validate and render', async () => {
  const { getBubbleSurfaceStyle } = await import('../src/theme/themes/index.ts');
  const brutalPack = validateThemePack({
    schemaVersion: 1,
    id: 'neo-brutal-test',
    name: 'Neo Brutal Test',
    baseSkin: 'bento',
    surfaces: {
      surfaceMode: 'oled',
      cardFrameStyle: 'neo_brutal',
      cardBorderColor: '#000000',
      cardShadowColor: '#000000',
      cardShadowOffsetX: 5,
      cardShadowOffsetY: 5,
      cardShadowOpacity: 1,
      cardShadowRadius: 0,
      cardElevation: 8,
    },
    palette: {
      accent: '#FFDE59',
      bgDark: '#FFFDF7',
      bgSurface: '#FFFFFF',
      bgSurfaceSubtle: '#F3EFE0',
      dockBg: '#FFFFFF',
    },
  });
  assert.ok(brutalPack);
  assert.equal(brutalPack.surfaces?.cardFrameStyle, 'neo_brutal');
  assert.equal(brutalPack.surfaces?.cardShadowOffsetX, 5);
  assert.equal(brutalPack.surfaces?.cardShadowRadius, 0);

  const pal = resolvePaletteWithPack('neo-brutal-test', brutalPack);
  const skin = resolveSkinWithPack('bento', brutalPack, pal.id);
  const cardStyle = getCardSurfaceStyle(pal, skin);
  assert.equal(cardStyle.shadowColor, '#000000');
  assert.deepEqual(cardStyle.shadowOffset, { width: 5, height: 5 });
  assert.equal(cardStyle.shadowOpacity, 1);
  assert.equal(cardStyle.shadowRadius, 0);
  assert.equal(cardStyle.borderColor, '#000000');

  const bubbleStyle = getBubbleSurfaceStyle(pal, skin, true);
  assert.equal(bubbleStyle.shadowColor, '#000000');
  assert.equal(bubbleStyle.shadowRadius, 0);

  for (const frame of ['win95_bevel', 'mac_classic', 'neumorphic']) {
    const p = validateThemePack({
      schemaVersion: 1,
      id: `${frame}-test`,
      name: frame,
      baseSkin: 'janitor',
      surfaces: { cardFrameStyle: frame },
    });
    assert.ok(p, `${frame} should validate`);
    assert.equal(p.surfaces?.cardFrameStyle, frame);
  }
});

test('Auto light-theme detection provides dark text on white/light palettes and light text on dark palettes', async () => {
  const { isLightColor, getThemeContrastColors } = await import('../src/theme/colors.ts');

  assert.equal(isLightColor('#FFFFFF'), true);
  assert.equal(isLightColor('#FFFDF7'), true);
  assert.equal(isLightColor('#C0C0C0'), true);
  assert.equal(isLightColor('#0c0e14'), false);

  const lightContrast = getThemeContrastColors({
    bgDark: '#FFFDF7',
    bgSurface: '#FFFFFF',
    accent: '#FFDE59',
    accentMuted: '#CA8A04',
  });
  assert.equal(lightContrast.isLight, true);
  assert.equal(lightContrast.textPrimary, '#0F172A');
  assert.equal(lightContrast.onAccent, '#0B0D12');
  assert.equal(lightContrast.accentText, '#CA8A04');

  const darkContrast = getThemeContrastColors({
    bgDark: '#0c0e14',
    bgSurface: '#12151e',
    accent: '#D4FF00',
    accentMuted: '#99CC00',
  });
  assert.equal(darkContrast.isLight, false);
  assert.equal(darkContrast.textPrimary, '#F8FAFC');
  assert.equal(darkContrast.accentText, '#D4FF00');
});
